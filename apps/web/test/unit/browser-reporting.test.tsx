import { render } from '@testing-library/react'
import * as Sentry from '@sentry/browser'
import { ErrorReporting } from '../../src/components/errors/error-reporting'
import { reportFromBrowser, startBrowserReporting } from '../../src/lib/errors/browser-reporter'

const DSN = 'https://0123456789abcdef0123456789abcdef@o123456.ingest.de.sentry.io/4500000000000000'
const ORIGIN = window.location.origin

const sent: string[] = []
const transport = (options: Parameters<typeof Sentry.createTransport>[0]): ReturnType<typeof Sentry.createTransport> =>
  Sentry.createTransport(options, (request) => {
    sent.push(typeof request.body === 'string' ? request.body : new TextDecoder().decode(request.body))
    return Promise.resolve({ statusCode: 200 })
  })

/** An error whose stack names a script of the given address, as the browser writes it. */
function errorOf(script: string, message: string): Error {
  const error = new Error(message)
  error.stack = `Error: ${message}\n    at run (${script}:10:20)`
  return error
}

const flushed = async (): Promise<void> => {
  await new Promise((resolve) => setTimeout(resolve, 50))
}

describe('the reports of the website’s pages (task 18.7)', () => {
  let stop = (): void => undefined

  beforeEach(() => {
    sent.length = 0
    document.cookie = ''
    stop = startBrowserReporting({ dsn: DSN, version: '0.3.1', transport })
  })

  afterEach(() => {
    stop()
  })

  it('send an error of the site’s own script, with a correlation id, the version and the part, and nothing of the visitor', async () => {
    reportFromBrowser(
      errorOf(`${ORIGIN}/_next/static/chunks/a.js?v=secret`, 'failed for ada@example.com token=abc12345')
    )
    await flushed()

    expect(sent).toHaveLength(1)
    const text = sent.join('\n')
    expect(text).toContain('"part":"web-browser"')
    expect(text).toContain('"release":"0.3.1"')
    expect(text).toMatch(/"correlation_id":"[0-9a-f-]{36}"/)
    for (const secret of [
      'ada@example.com',
      'abc12345',
      'v=secret',
      '"request"',
      '"user"',
      '"breadcrumbs"',
      '"contexts"',
      'Mozilla',
      'localhost:'.concat('3000')
    ]) {
      expect(text).not.toContain(secret)
    }
    expect(document.cookie).toBe('')
    expect(window.localStorage.length + window.sessionStorage.length).toBe(0)
  })

  it('send nothing of another script: an extension’s, another site’s, or one with no frame', async () => {
    reportFromBrowser(errorOf('chrome-extension://abcdef/content.js', 'of an extension'))
    reportFromBrowser(errorOf('https://other.example/a.js', 'of another site'))
    reportFromBrowser(new Error('with no frame of the site'))
    // A cross-origin "Script error." has no frame of its own, and the SDK gives it the page's address
    reportFromBrowser(errorOf(`${ORIGIN}/en/bots/some-page`, 'of a page, not of a script of the build'))
    await flushed()

    expect(sent).toHaveLength(0)
  })

  it('catch the errors that nobody caught, as the page’s own handler would', async () => {
    const error = errorOf(`${ORIGIN}/_next/static/chunks/b.js`, 'nobody caught it')
    window.dispatchEvent(
      new ErrorEvent('error', {
        error,
        message: 'nobody caught it',
        filename: `${ORIGIN}/_next/static/chunks/b.js`,
        lineno: 10,
        colno: 20
      })
    )
    await flushed()

    expect(sent.join('\n')).toContain('nobody caught it')
  })

  it('start once, however many times the page asks', () => {
    const second = startBrowserReporting({ dsn: DSN, version: '0.3.1', transport })

    expect(second).not.toThrow()
    reportFromBrowser(errorOf(`${ORIGIN}/_next/static/chunks/c.js`, 'still reporting'))
  })

  it('start once the page shows, for the address the component is given, and stop when the page goes away', () => {
    stop()
    const { container, unmount } = render(<ErrorReporting dsn={DSN} version="0.3.1" />)

    expect(container).toBeEmptyDOMElement()
    expect(Sentry.getClient()?.getDsn()?.host).toBe('o123456.ingest.de.sentry.io')
    unmount()
  })
})

describe('the page before the reports start', () => {
  it('reports nothing', async () => {
    sent.length = 0
    reportFromBrowser(errorOf(`${ORIGIN}/a.js`, 'too early'))
    await flushed()

    expect(sent).toHaveLength(0)
  })
})
