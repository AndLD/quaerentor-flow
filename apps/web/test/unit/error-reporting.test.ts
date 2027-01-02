/** @jest-environment node */
import { createTransport } from '@sentry/node'
import { correlationIdOf } from '../../src/lib/errors/request-id'
import { webServerReporter, WebServerErrorReporter } from '../../src/lib/errors/server-reporter'
import { onRequestError } from '../../src/instrumentation'

const DSN = 'https://0123456789abcdef0123456789abcdef@o123456.ingest.de.sentry.io/4500000000000000'

const sent: string[] = []
const transport: ConstructorParameters<typeof WebServerErrorReporter>[0]['transport'] = (options) =>
  createTransport(options, (request) => {
    sent.push(typeof request.body === 'string' ? request.body : Buffer.from(request.body).toString('utf8'))
    return Promise.resolve({ statusCode: 200 })
  })

describe('the reports of the website’s server (task 18.7)', () => {
  beforeEach(() => {
    sent.length = 0
  })

  it('send the error with its correlation id, the version and the part, and nothing of the person whose request failed', async () => {
    const reporter = new WebServerErrorReporter({ dsn: DSN, version: '0.3.1', transport })
    const error = Object.assign(
      new Error('render failed for ada@example.com at https://site.example/bots/abc?token=secret123'),
      {
        request: { headers: { cookie: 'SECRETCOOKIE' } },
        digest: '12345'
      }
    )

    const id = reporter.report(error, 'request', 'req-9')
    await reporter.flush()

    expect(id).toMatch(/^[0-9a-f]{32}$/)
    const text = sent.join('\n')
    expect(text).toContain('"correlation_id":"req-9"')
    expect(text).toContain('"part":"web"')
    expect(text).toContain('"release":"0.3.1"')
    for (const secret of [
      'ada@example.com',
      'secret123',
      'SECRETCOOKIE',
      '"request":',
      '"user"',
      '"breadcrumbs"',
      '12345'
    ]) {
      expect(text).not.toContain(secret)
    }
  })

  it('take the correlation id of a request as the API does, and make one for a request without a good one', () => {
    expect(correlationIdOf({ 'x-request-id': 'abc-123' })).toBe('abc-123')
    expect(correlationIdOf({ 'x-request-id': 'bad id!' })).toMatch(/^[0-9a-f-]{36}$/)
    expect(correlationIdOf({})).toMatch(/^[0-9a-f-]{36}$/)
  })

  it('report nowhere while no address is set, and refuse an address that is not of the EU region', async () => {
    expect(webServerReporter()).toBeNull()
    await expect(onRequestError(new Error('x'), { headers: {} })).resolves.toBeUndefined()
    const { readWebEnvironment } = await import('../../src/environment')
    expect(() => readWebEnvironment({ SENTRY_DSN: 'https://0123456789abcdef@o1.ingest.sentry.io/2' })).toThrow(
      'SENTRY_DSN'
    )
    expect(readWebEnvironment({ SENTRY_DSN: DSN }).SENTRY_DSN).toBe(DSN)
  })

  it('never let a failure of its own reach the caller, and flush with nothing to send', async () => {
    const reporter = new WebServerErrorReporter({ dsn: DSN, version: '0.3.1', transport })
    Object.assign(reporter, {
      client: {
        captureException: () => {
          throw new Error('the client broke')
        },
        flush: () => Promise.reject(new Error('the client broke'))
      }
    })

    expect(reporter.report(new Error('x'), 'request', 'req-1')).toBeNull()
    await expect(reporter.flush()).resolves.toBeUndefined()
  })

  it('make the server’s reporter once from the settings, with Sentry’s own way of sending when none is given', async () => {
    process.env['SENTRY_DSN'] = DSN
    try {
      jest.resetModules()
      const { webServerReporter: made } = await import('../../src/lib/errors/server-reporter')
      expect(made()?.constructor.name).toBe('WebServerErrorReporter')
      expect(made()).toBe(made())
    } finally {
      delete process.env['SENTRY_DSN']
    }
  })
})
