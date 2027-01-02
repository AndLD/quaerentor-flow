import { REPORT_PART, REPORT_PLACE, runInContext } from '@quaerentor/kernel'
import { createTransport } from '@sentry/node'
import { SentryErrorReporter } from '../../../src/errors/index.js'

const DSN = 'https://0123456789abcdef0123456789abcdef@o123456.ingest.de.sentry.io/4500000000000000'

/** A transport that keeps each envelope as the text that would have left the process. */
function capturingTransport(): {
  sent: string[]
  transport: ConstructorParameters<typeof SentryErrorReporter>[0]['transport']
} {
  const sent: string[] = []
  return {
    sent,
    transport: (options) =>
      createTransport(options, (request) => {
        sent.push(typeof request.body === 'string' ? request.body : Buffer.from(request.body).toString('utf8'))
        return Promise.resolve({ statusCode: 200 })
      })
  }
}

const reporterOf = (
  transport: ConstructorParameters<typeof SentryErrorReporter>[0]['transport']
): SentryErrorReporter => new SentryErrorReporter({ dsn: DSN, part: REPORT_PART.Api, version: '0.3.1', transport })

/** The error of a library that hung a request, a body, a key and a person on itself. */
function leakyError(): Error {
  const error = new Error(
    [
      'Failed for ada.lovelace@example.com from 203.0.113.77 and 2001:db8:85a3:0:0:8a2e:370:7334',
      'at https://api.example.com/v1/users/ada?token=abc123&session=xyz789',
      'calling https://api.telegram.org/bot123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw0/sendMessage',
      'key AIzaSyA-1234567890abcdefghijklmnopqrstuv and tvly-abcdefghijklmnopqrstuvwxyz',
      'Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0.c2lnbmF0dXJl',
      'Cookie: __session=SECRETCOOKIEVALUE; other=1',
      'password=hunter2hunter2'
    ].join('\n')
  )
  Object.assign(error, {
    request: { headers: { cookie: 'SECRETCOOKIEVALUE' }, body: { text: 'MY PRIVATE POST TEXT' } },
    user: { email: 'ada.lovelace@example.com' },
    botText: 'MY PRIVATE BOT PROMPT',
    cause: new Error('inner for bob@example.org')
  })
  return error
}

describe('the Sentry adapter of the error reporter', () => {
  it('sends the error with its correlation id, the version and the part, and gives back the event id', async () => {
    const { sent, transport } = capturingTransport()
    const reporter = reporterOf(transport)

    const id = runInContext({ correlationId: 'req-42' }, () => reporter.report(new Error('boom'), REPORT_PLACE.Request))
    await reporter.flush()

    expect(id).toMatch(/^[0-9a-f]{32}$/)
    expect(sent).toHaveLength(1)
    const text = sent[0] ?? ''
    expect(text).toContain(`"event_id":"${String(id)}"`)
    expect(text).toContain('"correlation_id":"req-42"')
    expect(text).toContain('"part":"api"')
    expect(text).toContain('"place":"request"')
    expect(text).toContain('"release":"0.3.1"')
    expect(text).toContain('boom')
  })

  it('sends nothing of a person: no email, address, cookie, header, body, key, token or text of a user', async () => {
    const { sent, transport } = capturingTransport()
    const reporter = reporterOf(transport)

    runInContext(
      { correlationId: 'req-1', userId: 'user-secret-id', runId: 'run-secret-id', botId: 'bot-secret-id' },
      () => reporter.report(leakyError(), REPORT_PLACE.Request)
    )
    await reporter.flush()

    const text = sent.join('\n')
    expect(text).toContain('Failed for [email]')
    for (const secret of [
      'ada.lovelace',
      'example.org',
      '203.0.113.77',
      '2001:db8',
      'abc123',
      'xyz789',
      'AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw0',
      'AIzaSyA-1234567890',
      'tvly-abcdefghij',
      'eyJhbGci',
      'SECRETCOOKIEVALUE',
      'hunter2',
      'MY PRIVATE POST TEXT',
      'MY PRIVATE BOT PROMPT',
      'user-secret-id',
      'run-secret-id',
      'bot-secret-id',
      '"request":',
      '"user"',
      '"breadcrumbs"',
      '"server_name"',
      '"contexts"',
      '/Users/andrey'
    ]) {
      expect(text).not.toContain(secret)
    }
  })

  it('sends the cause of an error with the error, cleaned as it is', async () => {
    const { sent, transport } = capturingTransport()
    const reporter = reporterOf(transport)

    reporter.report(new Error('outer', { cause: new Error('inner for bob@example.org') }), REPORT_PLACE.Job)
    await reporter.flush()

    const text = sent.join('\n')
    expect(text).toContain('inner for [email]')
    expect(text).toContain('outer')
    expect(text).not.toContain('bob@')
  })

  it('reports only the errors of the code: no session, no transaction, no log, no profile, no replay', async () => {
    const { sent, transport } = capturingTransport()
    const reporter = reporterOf(transport)

    reporter.report(new Error('once'), REPORT_PLACE.Job)
    await reporter.flush()

    expect(sent).toHaveLength(1)
    const types = (sent[0] ?? '')
      .split('\n')
      .filter((line) => line.includes('"type"'))
      .join('')
    expect(types).toContain('"type":"event"')
    expect(types).not.toMatch(
      /"type":"(session|sessions|transaction|span|log|profile|replay_event|client_report|check_in|statsd|metric)"/
    )
  })

  it('reports a thing that is no Error by its text only, and never throws', async () => {
    const { sent, transport } = capturingTransport()
    const reporter = reporterOf(transport)

    expect(reporter.report('plain text for ada@example.com', REPORT_PLACE.Process)).toMatch(/^[0-9a-f]{32}$/)
    expect(reporter.report(undefined, REPORT_PLACE.Process)).not.toBeNull()
    await reporter.flush()

    expect(sent.join('')).not.toContain('ada@example.com')
  })
})
