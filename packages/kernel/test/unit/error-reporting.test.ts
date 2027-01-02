import {
  cleanedForReport,
  errorForReport,
  isEuSentryDsn,
  isOfOrigin,
  NO_ERROR_REPORTER,
  reducedEvent,
  reportEnvironment,
  REPORT_PLACE
} from '../../src/error-reporting.js'

describe('the address of Sentry', () => {
  it.each([
    'https://0123456789abcdef0123456789abcdef@o4500000000000000.ingest.de.sentry.io/4500000000000001',
    'https://abcdefgh12345678@o1.ingest.de.sentry.io/2'
  ])('takes %s', (dsn) => {
    expect(isEuSentryDsn(dsn)).toBe(true)
  })

  it.each([
    '',
    'not an address',
    'https://0123456789abcdef@o1.ingest.sentry.io/2',
    'https://0123456789abcdef@o1.ingest.us.sentry.io/2',
    'http://0123456789abcdef@o1.ingest.de.sentry.io/2',
    'https://@o1.ingest.de.sentry.io/2',
    'https://0123456789abcdef:secret@o1.ingest.de.sentry.io/2',
    'https://0123456789abcdef@ingest.de.sentry.io/2',
    'https://0123456789abcdef@o1.ingest.de.sentry.io.evil.example/2',
    'https://0123456789abcdef@o1.ingest.de.sentry.io:8443/2',
    'https://0123456789abcdef@o1.ingest.de.sentry.io/2?x=1',
    'https://0123456789abcdef@o1.ingest.de.sentry.io/project'
  ])('refuses %j', (dsn) => {
    expect(isEuSentryDsn(dsn)).toBe(false)
  })
})

describe('the cleaning of a text for a report', () => {
  it('replaces emails, network addresses, keys, credentials and the query of an address', () => {
    const cleaned = cleanedForReport(
      'ada@example.com 203.0.113.7 2001:db8:85a3:0:0:8a2e:370:7334 https://user:pw@host.example/path/AbCdEfGhIjKlMnOpQrStUv?token=1#x password=hunter2 Bearer abcdefgh12345678'
    )
    expect(cleaned).toBe(
      '[email] [address] [address] https://host.example/path/[redacted] password=[redacted] Bearer [redacted]'
    )
  })

  it('leaves the text of an ordinary error as it is', () => {
    expect(cleanedForReport('Cannot read properties of undefined (reading "id")')).toBe(
      'Cannot read properties of undefined (reading "id")'
    )
  })

  it('cuts a long text and joins its lines', () => {
    const cleaned = cleanedForReport(`first\nsecond ${'x'.repeat(400)}`)
    expect(cleaned.startsWith('first | second ')).toBe(true)
    expect(cleaned).toHaveLength(301)
    expect(cleaned.endsWith('…')).toBe(true)
  })
})

describe('the error of a report', () => {
  it('is a new error with the type, the cleaned message, the frames of the stack and the cause, and nothing else', () => {
    const original = Object.assign(new TypeError('bad for ada@example.com'), {
      request: { body: 'secret' },
      cause: new Error('inner 203.0.113.9')
    })
    const kept = errorForReport(original)
    expect(kept).not.toBe(original)
    expect(kept.name).toBe('TypeError')
    expect(kept.message).toBe('bad for [email]')
    expect(kept.stack).toContain('TypeError: bad for [email]')
    expect(kept.stack).toContain('error-reporting.test')
    expect(kept.cause).toMatchObject({ message: 'inner [address]' })
    expect(Object.keys(kept)).not.toContain('request')
    expect(JSON.stringify(kept.stack)).not.toContain('ada@')
  })

  it('keeps the name of the home folder out of a path, and the scope of a package in it', () => {
    const error = new Error('x')
    error.stack =
      'Error: x\n    at run (/Users/ada/work/node_modules/@scope/pkg/index.js:1:2)\n    at go (/home/bob/app.js:3:4)'
    const { stack } = errorForReport(error)
    expect(stack).toContain('(~/work/node_modules/@scope/pkg/index.js:1:2)')
    expect(stack).toContain('(~/app.js:3:4)')
  })

  it('keeps only the text of a thing that is no error, and stops a cycle of causes', () => {
    expect(errorForReport('plain 203.0.113.9').message).toBe('plain [address]')
    const loop = new Error('loop')
    loop.cause = loop
    let depth = 0
    for (let kept: unknown = errorForReport(loop); kept instanceof Error; kept = kept.cause) depth += 1
    expect(depth).toBeLessThanOrEqual(5)
  })
})

describe('the event of a report', () => {
  it('is rebuilt from what is allowed, so a field that is not named is never sent', () => {
    const event = {
      event_id: 'abc',
      level: 'error',
      release: '0.3.1',
      request: { headers: { cookie: 'x' } },
      user: { ip_address: '203.0.113.5' },
      breadcrumbs: [{ message: 'click' }],
      server_name: 'host',
      tags: { correlation_id: 'c1', part: 'api', place: 'job', other: 'no', nested: { a: 1 } },
      exception: {
        values: [
          {
            type: 'Error',
            value: 'a@b.co',
            stacktrace: { frames: [{ filename: 'https://x.example/a.js?k=1', vars: { a: 1 } }] }
          }
        ]
      }
    }
    expect(reducedEvent(event)).toEqual({
      event_id: 'abc',
      level: 'error',
      release: '0.3.1',
      tags: { correlation_id: 'c1', part: 'api', place: 'job' },
      exception: {
        values: [{ type: 'Error', value: '[email]', stacktrace: { frames: [{ filename: 'https://x.example/a.js' }] } }]
      }
    })
  })

  it('tells an error of the site’s own pages from one of another script', () => {
    const framed = (filename: string): Parameters<typeof isOfOrigin>[0] => ({
      exception: { values: [{ stacktrace: { frames: [{ filename }] } }] }
    })
    expect(isOfOrigin(framed('https://site.example/_next/static/a.js'), 'https://site.example')).toBe(true)
    expect(isOfOrigin(framed('chrome-extension://abc/x.js'), 'https://site.example')).toBe(false)
    expect(isOfOrigin(framed('https://site.example.evil.test/a.js'), 'https://site.example')).toBe(false)
    expect(isOfOrigin({}, 'https://site.example')).toBe(false)
  })
})

describe('the reporter that reports nowhere', () => {
  it('gives no event id and waits for nothing', async () => {
    expect(NO_ERROR_REPORTER.report(new Error('x'), REPORT_PLACE.Request)).toBeNull()
    await expect(NO_ERROR_REPORTER.flush()).resolves.toBeUndefined()
  })
})

describe('what the review of the cleaning found (task 18.7)', () => {
  it('reads a huge message in no time: the text is cut before any expression looks at it', () => {
    const started = Date.now()
    for (const unit of ['a', '1', 'a1', 'a@', '12345:']) cleanedForReport(unit.repeat(80_000))

    expect(Date.now() - started).toBeLessThan(1000)
  })

  it.each([
    ['access_token=abc', 'access_token=[redacted]'],
    ['refresh_token: abc', 'refresh_token: [redacted]'],
    ['client_secret=abc', 'client_secret=[redacted]'],
    ['accessToken=abc', 'accessToken=[redacted]'],
    ['{"cookie":"a=b; c=d","x":1}', '{"cookie": [redacted]'],
    ['{"authorization":"Basic YWRh"}', '{"authorization": [redacted]'],
    ['GET /callback?code=abc123&state=x failed', 'GET /callback failed'],
    ['key sk-proj-abcdefghijklmnopqrstuvwxyz', 'key [redacted]'],
    ['aws AKIAIOSFODNN7EXAMPLE', 'aws [redacted]'],
    ['store creem_test_abcdefgh12345', 'store [redacted]'],
    ['peer 2001:db8::1 and ::1 and fe80::1ff:fe23:4567:890a', 'peer [address] and [address] and [address]'],
    ['mail ada@пошта.укр', 'mail [email]'],
    ['chat -1001234567890 phone +380 50 123 45 67', 'chat [redacted] phone [redacted]'],
    ['user @ada_lovelace wrote', 'user [name] wrote'],
    ["Cannot find module '@nestjs/common'", "Cannot find module '@nestjs/common'"],
    ['a run at 12:30:45 of 2027-01-02', 'a run at 12:30:45 of 2027-01-02']
  ])('cleans %j', (text, expected) => {
    expect(cleanedForReport(text)).toBe(expected)
  })

  it('takes out a quoted sentence, and keeps the quoted word of the code', () => {
    expect(cleanedForReport('Unexpected token \'H\', "Hello my post" is not valid JSON')).toBe(
      'Unexpected token \'H\', "[text]" is not valid JSON'
    )
    expect(cleanedForReport(`reading 'id' of undefined`)).toBe(`reading 'id' of undefined`)
  })

  it('never takes a line of the message for a frame of the stack', () => {
    const error = new Error('first\n    at https://evil.example/x.js:1:2\nada@example.com:1:2')
    const { stack } = errorForReport(error)

    // The message is the first line, joined into one; only the frames of the real stack follow it
    const [message = '', ...frames] = stack?.split('\n') ?? []
    expect(message).toMatch(/^Error: first \| at /)
    expect(frames.join('\n')).not.toContain('evil.example')
    expect(frames.join('\n')).not.toContain('ada@')
  })

  it('tells of a store error its query and its code only, so no value of a user is in it', () => {
    const error = Object.assign(
      new Error('Invalid `prisma.bot.create()` invocation: data: { name: "Mine", prompt: "my private prompt" }'),
      {
        code: 'P2002'
      }
    )
    error.name = 'PrismaClientKnownRequestError'

    expect(errorForReport(error).message).toBe('PrismaClientKnownRequestError at prisma.bot.create (P2002)')
  })

  it('keeps the environment of a deployment apart from a run from the sources', () => {
    expect(reportEnvironment('production')).toBe('production')
    expect(reportEnvironment('test')).toBe('development')
    expect(reportEnvironment(undefined)).toBe('development')
  })
})

describe('the shapes of events and errors that a report meets (task 18.7)', () => {
  it('keeps every field that is allowed when it is there, and invents none when it is not', () => {
    const full = {
      event_id: 'e',
      timestamp: 1,
      platform: 'node',
      level: 'error',
      release: '1',
      environment: 'production',
      sdk: { name: 'sdk' },
      tags: { correlation_id: 'c' },
      exception: {
        values: [
          {
            type: 'Error',
            value: 'v',
            stacktrace: {
              frames: [{ filename: 'a.js', function: 'f', module: 'm', lineno: 1, colno: 2, in_app: true }]
            }
          }
        ]
      }
    }

    expect(reducedEvent(full)).toEqual(full)
    expect(reducedEvent({})).toEqual({ tags: {} })
    expect(reducedEvent({ exception: { values: [{}, { stacktrace: { frames: [{}] } }] } })).toEqual({
      tags: {},
      exception: { values: [{}, { stacktrace: { frames: [{}] } }] }
    })
  })

  it('reads the stack of Firefox and Safari, and an error that has no stack', () => {
    const browser = new Error('x')
    browser.stack = 'run@https://site.example/_next/a.js:10:20\nnoise line'
    expect(errorForReport(browser).stack).toBe('Error: x\nrun@https://site.example/_next/a.js:10:20')

    const bare = new Error('y')
    delete bare.stack
    expect(errorForReport(bare).stack).toBe('Error: y')
  })

  it('tells a store error by its code alone when it names no query, and by its query alone when it has no code', () => {
    const named = (message: string, code?: string): Error => {
      const error = Object.assign(new Error(message), code === undefined ? {} : { code })
      error.name = 'PrismaClientInitializationError'
      return error
    }

    expect(errorForReport(named('cannot reach the store at postgres://u:p@h/db', 'P1001')).message).toBe(
      'PrismaClientInitializationError (P1001)'
    )
    expect(errorForReport(named('Invalid `prisma.user.findMany()` invocation')).message).toBe(
      'PrismaClientInitializationError at prisma.user.findMany'
    )
  })

  it('takes the name of an error that has none', () => {
    const error = new Error('z')
    error.name = ''
    expect(errorForReport(error).name).toBe('Error')
  })
})
