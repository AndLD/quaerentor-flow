import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it } from 'node:test'
import { parseEnvFile } from '../sync-github-env.mjs'
import { OPTIONAL, serviceValues } from './env.mjs'

const example = readFileSync(fileURLToPath(new URL('./.env.example', import.meta.url)), 'utf8')
const names = [...parseEnvFile(example).keys()]
const full = Object.fromEntries(
  names.filter((name) => !OPTIONAL.includes(name)).map((name) => [name, name === 'SITE_DOMAIN' ? 'example.com' : 'v'])
)

describe('the values of the service', () => {
  it('writes every name that has a value, and leaves the optional empty ones out', () => {
    const lines = serviceValues(example, { ...full, LOG_LEVEL: '', UNRELATED: 'x' })
      .trim()
      .split('\n')

    assert.equal(lines.length, names.length - OPTIONAL.length)
    assert.ok(lines.includes('SITE_DOMAIN=example.com'))
  })

  it('names what is missing, without a value', () => {
    const rest = Object.fromEntries(Object.entries(full).filter(([name]) => name !== 'DATABASE_URL'))
    assert.throws(() => serviceValues(example, rest), /lacks DATABASE_URL/)
  })

  for (const value of ["pa'ss", 'two\nlines']) {
    it(`refuses a value that would end a line of an environment file (${JSON.stringify(value)})`, () => {
      assert.throws(() => serviceValues(example, { ...full, SESSIONS_KEY: value }), /value of SESSIONS_KEY/)
    })
  }

  for (const domain of ['https://example.com', 'example.com/', 'example.com:443', 'localhost', 'a b.com']) {
    it(`refuses the domain ${domain}`, () => {
      assert.throws(() => serviceValues(example, { ...full, SITE_DOMAIN: domain }), /domain name/)
    })
  }

  it("adds the site's address when the pool's address is given, so that the API turns the sign-in with Google on (I-65)", () => {
    const pool = 'https://quaerentor-prod.auth.eu-central-1.amazoncognito.com'
    const lines = serviceValues(example, { ...full, COGNITO_DOMAIN: pool })
      .trim()
      .split('\n')

    assert.ok(lines.includes(`COGNITO_DOMAIN=${pool}`))
    assert.ok(lines.includes('SITE_URL=https://example.com'))
    assert.ok(!serviceValues(example, full).includes('SITE_URL'), 'no Google, no address to come back to')
  })

  for (const address of [
    'quaerentor.auth.example.com',
    'http://x.auth.example.com',
    'https://x.example.com/',
    'https://x.example.com:443'
  ]) {
    it(`refuses the pool's address ${address}`, () => {
      assert.throws(() => serviceValues(example, { ...full, COGNITO_DOMAIN: address }), /COGNITO_DOMAIN/)
    })
  }

  it('takes the trial of the certificates only as on', () => {
    assert.match(serviceValues(example, { ...full, CERTIFICATE_TRIAL: 'on' }), /^CERTIFICATE_TRIAL=on$/m)
    assert.throws(() => serviceValues(example, { ...full, CERTIFICATE_TRIAL: 'yes' }), /on or not set/)
  })
})

describe('the address of support (18.8)', () => {
  it('is optional and passes on as it is', () => {
    assert.doesNotMatch(serviceValues(example, full), /SUPPORT_EMAIL/)
    assert.match(
      serviceValues(example, { ...full, SUPPORT_EMAIL: 'support@example.test' }),
      /^SUPPORT_EMAIL=support@example\.test$/m
    )
  })

  for (const address of ['support', 'support@', '@example.test', 'a b@example.test', 'support@example']) {
    it(`refuses ${address}`, () => {
      assert.throws(() => serviceValues(example, { ...full, SUPPORT_EMAIL: address }), /SUPPORT_EMAIL/)
    })
  }
})

describe('the address of the "Support us" link (14.8)', () => {
  it('is optional and passes on as it is', () => {
    assert.doesNotMatch(serviceValues(example, full), /SUPPORT_URL/)
    assert.match(
      serviceValues(example, { ...full, SUPPORT_URL: 'https://donate.example.test/flow' }),
      /^SUPPORT_URL=https:\/\/donate\.example\.test\/flow$/m
    )
  })

  for (const address of ['http://donate.example.test', 'donate.example.test', 'https://', 'javascript:alert(1)']) {
    it(`refuses ${address}`, () => {
      assert.throws(() => serviceValues(example, { ...full, SUPPORT_URL: address }), /SUPPORT_URL/)
    })
  }
})

describe("Sentry's address (18.7)", () => {
  const dsn = 'https://0123456789abcdef0123456789abcdef@o1234.ingest.de.sentry.io/4500000000000001'

  it('is optional, and passes on as it is when it is an address of the EU region', () => {
    assert.doesNotMatch(serviceValues(example, full), /SENTRY_DSN/)
    assert.match(serviceValues(example, { ...full, SENTRY_DSN: dsn }), new RegExp(`^SENTRY_DSN=${dsn}$`, 'm'))
  })

  for (const address of [
    'https://0123456789abcdef@o1234.ingest.sentry.io/1',
    'https://0123456789abcdef@o1234.ingest.us.sentry.io/1',
    'http://0123456789abcdef@o1234.ingest.de.sentry.io/1',
    'https://0123456789abcdef@o1234.ingest.de.sentry.io.example.test/1',
    'https://0123456789abcdef:secret@o1234.ingest.de.sentry.io/1',
    'https://0123456789abcdef@o1234.ingest.de.sentry.io/1?x=1',
    'nonsense-value'
  ]) {
    it(`refuses ${address}, and never prints it`, () => {
      assert.throws(
        () => serviceValues(example, { ...full, SENTRY_DSN: address }),
        (error) => /SENTRY_DSN is an address of Sentry/.test(error.message) && !error.message.includes(address)
      )
    })
  }
})

describe("Umami's values (14.12, I-162)", () => {
  const umami = {
    UMAMI_SCRIPT_URL: 'https://analytics.example.test/script.js',
    UMAMI_WEBSITE_ID: '0b7c2f4e-2f3a-4a49-9f4c-6f1d0c1a2b3c'
  }

  it('are optional, and pass on as they are when both are set', () => {
    assert.doesNotMatch(serviceValues(example, full), /UMAMI/)
    const values = serviceValues(example, { ...full, ...umami })
    assert.match(values, /^UMAMI_SCRIPT_URL=https:\/\/analytics\.example\.test\/script\.js$/m)
    assert.match(values, /^UMAMI_WEBSITE_ID=0b7c2f4e-2f3a-4a49-9f4c-6f1d0c1a2b3c$/m)
  })

  it('pass on the site id alone, which the web server answers with the script of the cloud', () => {
    const values = serviceValues(example, { ...full, UMAMI_WEBSITE_ID: umami.UMAMI_WEBSITE_ID })
    assert.match(values, /^UMAMI_WEBSITE_ID=0b7c2f4e-2f3a-4a49-9f4c-6f1d0c1a2b3c$/m)
    assert.doesNotMatch(values, /UMAMI_SCRIPT_URL/)
  })

  it('refuse the script with no id, empty or missing', () => {
    assert.throws(
      () => serviceValues(example, { ...full, UMAMI_SCRIPT_URL: umami.UMAMI_SCRIPT_URL }),
      /only with UMAMI_WEBSITE_ID/
    )
    assert.throws(
      () => serviceValues(example, { ...full, UMAMI_SCRIPT_URL: umami.UMAMI_SCRIPT_URL, UMAMI_WEBSITE_ID: '' }),
      /only with UMAMI_WEBSITE_ID/
    )
  })

  for (const address of [
    'http://analytics.example.test/script.js',
    'analytics.example.test',
    'https://',
    'javascript:alert(1)'
  ]) {
    it(`refuse the script ${address}`, () => {
      assert.throws(() => serviceValues(example, { ...full, ...umami, UMAMI_SCRIPT_URL: address }), /UMAMI_SCRIPT_URL/)
    })
  }

  it('refuse an id that is not a UUID', () => {
    assert.throws(() => serviceValues(example, { ...full, ...umami, UMAMI_WEBSITE_ID: 'site' }), /UMAMI_WEBSITE_ID/)
  })
})

describe('the search engines (14.13)', () => {
  it('are shut out by default: no address, no token', () => {
    assert.doesNotMatch(serviceValues(example, full), /SITE_ORIGIN|SEARCH_/)
  })

  it('get the origin from the domain when the indexing is on, and the token as it is', () => {
    const token = 'abcdefghijklmnopqrstuvwxyz0123456789_-AB'
    const values = serviceValues(example, { ...full, SEARCH_INDEXING: 'on', SEARCH_CONSOLE_CODE: token })
    assert.match(values, new RegExp(`^SITE_ORIGIN=https://${full.SITE_DOMAIN.replaceAll('.', '\\.')}$`, 'm'))
    assert.match(values, new RegExp(`^SEARCH_CONSOLE_CODE=${token}$`, 'm'))
  })

  it('refuses a switch that is not on, and a token that is the whole record', () => {
    assert.throws(() => serviceValues(example, { ...full, SEARCH_INDEXING: 'yes' }), /on or not set/)
    assert.throws(
      () =>
        serviceValues(example, {
          ...full,
          SEARCH_CONSOLE_CODE: 'google-site-verification=abcdefghijklmnopqrstuvwxyz'
        }),
      /SEARCH_CONSOLE_CODE/
    )
  })
})

describe("the runner's clean-up of the candidates (I-176)", () => {
  const on = { SERVICE_CANDIDATES_CLEANUP_ENABLED: 'true', SERVICE_CANDIDATES_CLEANUP_DAYS: '14' }

  it('is off with nothing set or both empty: no line, so the runner keeps its defaults', () => {
    for (const values of [
      full,
      { ...full, SERVICE_CANDIDATES_CLEANUP_ENABLED: '', SERVICE_CANDIDATES_CLEANUP_DAYS: '' }
    ])
      assert.doesNotMatch(serviceValues(example, values), /CLEANUP/)
  })

  it("passes both on under the runner's names, and never under the service's own", () => {
    const values = serviceValues(example, { ...full, ...on })
    assert.match(values, /^CANDIDATES_CLEANUP_ENABLED=true$/m)
    assert.match(values, /^CANDIDATES_CLEANUP_DAYS=14$/m)
    assert.doesNotMatch(values, /SERVICE_CANDIDATES/)
  })

  it('passes each on alone', () => {
    const switched = serviceValues(example, { ...full, SERVICE_CANDIDATES_CLEANUP_ENABLED: 'false' })
    assert.match(switched, /^CANDIDATES_CLEANUP_ENABLED=false$/m)
    assert.doesNotMatch(switched, /CANDIDATES_CLEANUP_DAYS/)
    const days = serviceValues(example, { ...full, SERVICE_CANDIDATES_CLEANUP_DAYS: '90' })
    assert.match(days, /^CANDIDATES_CLEANUP_DAYS=90$/m)
    assert.doesNotMatch(days, /CANDIDATES_CLEANUP_ENABLED/)
  })

  it("does not read the names of the VM's process, which the same environment holds", () => {
    const values = serviceValues(example, {
      ...full,
      CANDIDATES_CLEANUP_ENABLED: 'true',
      CANDIDATES_CLEANUP_DAYS: '7'
    })
    assert.doesNotMatch(values, /CLEANUP/)
  })

  for (const value of ['yes', 'TRUE', '1', 'on'])
    it(`refuses the switch ${value}`, () => {
      assert.throws(
        () => serviceValues(example, { ...full, SERVICE_CANDIDATES_CLEANUP_ENABLED: value }),
        /SERVICE_CANDIDATES_CLEANUP_ENABLED/
      )
    })

  for (const value of ['0', '-3', '1.5', 'thirty', '30 days', '1000000'])
    it(`refuses ${value} days`, () => {
      assert.throws(
        () => serviceValues(example, { ...full, SERVICE_CANDIDATES_CLEANUP_DAYS: value }),
        /SERVICE_CANDIDATES_CLEANUP_DAYS/
      )
    })
})

describe("the alarm chat's two values (I-102)", () => {
  const chat = { ALARM_TELEGRAM_TOKEN: '123456:alarm-token', ALARM_TELEGRAM_CHAT: '-100500' }

  const written = (values) => {
    const folder = mkdtempSync(join(tmpdir(), 'env-'))
    const output = join(folder, 'values')
    const script = fileURLToPath(new URL('./env.mjs', import.meta.url))
    const run = spawnSync(process.execPath, [script, output], { env: values, encoding: 'utf8' })
    assert.equal(run.status, 0, run.stderr)
    const text = readFileSync(output, 'utf8')
    rmSync(folder, { recursive: true, force: true })
    return { text, log: run.stdout + run.stderr }
  }

  it('writes both, and prints neither', () => {
    const { text, log } = written({ ...full, ...chat })

    assert.match(text, /^ALARM_TELEGRAM_TOKEN=123456:alarm-token$/m)
    assert.match(text, /^ALARM_TELEGRAM_CHAT=-100500$/m)
    assert.doesNotMatch(log, /alarm-token|-100500|alarms of the service are off/)
  })

  for (const [missing, values] of [
    ['both', {}],
    ['the chat', { ALARM_TELEGRAM_TOKEN: chat.ALARM_TELEGRAM_TOKEN }],
    ['the token', { ALARM_TELEGRAM_CHAT: chat.ALARM_TELEGRAM_CHAT }],
    ['a chat of spaces alone', { ...chat, ALARM_TELEGRAM_CHAT: ' \n' }]
  ]) {
    it(`still deploys without ${missing}, and says that the alarms are off`, () => {
      const { log } = written({ ...full, ...values })

      assert.match(log, /the alarms of the service are off/)
      assert.doesNotMatch(log, /alarm-token|-100500/)
    })
  }

  it('leaves out the spaces and the line end that a pasted secret may carry', () => {
    const { text } = written({
      ...full,
      ALARM_TELEGRAM_TOKEN: ` ${chat.ALARM_TELEGRAM_TOKEN}\n`,
      ALARM_TELEGRAM_CHAT: '-100500\r\n'
    })

    assert.match(text, /^ALARM_TELEGRAM_TOKEN=123456:alarm-token\nALARM_TELEGRAM_CHAT=-100500$/m)
  })

  it("are names of the API's environment file alone", () => {
    for (const [service, listed] of [
      ['api', true],
      ['runner', false],
      ['web', false]
    ]) {
      const file = new URL(`../../apps/${service}/.env.example`, import.meta.url)
      const names = parseEnvFile(readFileSync(fileURLToPath(file), 'utf8'))
      for (const name of Object.keys(chat)) assert.equal(names.has(name), listed, `${name} in ${service}`)
    }
  })
})

describe("the key that resets a person's multi-factor sign-in (I-171)", () => {
  const key = { COGNITO_ADMIN_ACCESS_KEY_ID: 'AKIAEXAMPLE', COGNITO_ADMIN_SECRET_ACCESS_KEY: 'not-a-secret' }

  it('passes both on as they are', () => {
    const values = serviceValues(example, { ...full, ...key })

    assert.match(values, /^COGNITO_ADMIN_ACCESS_KEY_ID=AKIAEXAMPLE$/m)
    assert.match(values, /^COGNITO_ADMIN_SECRET_ACCESS_KEY=not-a-secret$/m)
  })

  for (const [name, env] of [
    ['missing', full],
    ['empty', { ...full, COGNITO_ADMIN_ACCESS_KEY_ID: '', COGNITO_ADMIN_SECRET_ACCESS_KEY: '' }]
  ]) {
    it(`deploys as before with neither, ${name}: the reset answers that signing in is not available`, () => {
      assert.doesNotMatch(serviceValues(example, env), /COGNITO_ADMIN/)
    })
  }

  it('refuses the id alone, and names the secret that is missing, with no value', () => {
    const env = { ...full, COGNITO_ADMIN_ACCESS_KEY_ID: key.COGNITO_ADMIN_ACCESS_KEY_ID }
    assert.throws(
      () => serviceValues(example, env),
      (error) => {
        assert.match(error.message, /COGNITO_ADMIN_SECRET_ACCESS_KEY is missing/)
        assert.doesNotMatch(error.message, /AKIAEXAMPLE/)
        return true
      }
    )
  })

  it('refuses the secret alone, and names the id that is missing, with no value', () => {
    const env = { ...full, COGNITO_ADMIN_SECRET_ACCESS_KEY: key.COGNITO_ADMIN_SECRET_ACCESS_KEY }
    assert.throws(
      () => serviceValues(example, env),
      (error) => {
        assert.match(error.message, /COGNITO_ADMIN_ACCESS_KEY_ID is missing/)
        assert.doesNotMatch(error.message, /not-a-secret/)
        return true
      }
    )
  })

  for (const value of ["se'cret", 'two\nlines']) {
    it(`refuses a secret with a quote or a line end like every value (${JSON.stringify(value)})`, () => {
      assert.throws(
        () => serviceValues(example, { ...full, ...key, COGNITO_ADMIN_SECRET_ACCESS_KEY: value }),
        /value of COGNITO_ADMIN_SECRET_ACCESS_KEY/
      )
    })
  }

  const ran = (values) => {
    const folder = mkdtempSync(join(tmpdir(), 'env-'))
    const output = join(folder, 'values')
    const script = fileURLToPath(new URL('./env.mjs', import.meta.url))
    const run = spawnSync(process.execPath, [script, output], { env: values, encoding: 'utf8' })
    const text = run.status === 0 ? readFileSync(output, 'utf8') : ''
    rmSync(folder, { recursive: true, force: true })
    return { run, text }
  }

  it('leaves out the spaces and the line end that a pasted key carries', () => {
    const { run, text } = ran({
      ...full,
      COGNITO_ADMIN_ACCESS_KEY_ID: ' AKIAEXAMPLE\n',
      COGNITO_ADMIN_SECRET_ACCESS_KEY: 'not-a-secret\r\n'
    })

    assert.equal(run.status, 0, run.stderr)
    assert.match(text, /^COGNITO_ADMIN_ACCESS_KEY_ID=AKIAEXAMPLE$/m)
    assert.match(text, /^COGNITO_ADMIN_SECRET_ACCESS_KEY=not-a-secret$/m)
  })

  it('takes a value of spaces alone as not set: the other one is refused by its name', () => {
    const { run, text } = ran({
      ...full,
      COGNITO_ADMIN_ACCESS_KEY_ID: 'AKIAEXAMPLE',
      COGNITO_ADMIN_SECRET_ACCESS_KEY: ' '
    })

    assert.equal(run.status, 1)
    assert.equal(text, '')
    assert.match(run.stderr, /COGNITO_ADMIN_SECRET_ACCESS_KEY is missing/)
    assert.doesNotMatch(run.stdout + run.stderr, /AKIAEXAMPLE/)
  })
})

describe('the emails of the accounts through SES (task 16.7)', () => {
  const sender = { EMAIL_FROM: 'no-reply@example.com', SES_REGION: 'eu-central-1' }
  const topic = 'arn:aws:sns:eu-central-1:123456789012:quaerentor-production-email-events'
  const key = { SES_ACCESS_KEY_ID: 'AKIAEXAMPLE', SES_SECRET_ACCESS_KEY: 'not-a-secret' }
  const names = [
    'EMAIL_FROM',
    'SES_REGION',
    'SES_CONFIGURATION_SET',
    'SES_ACCESS_KEY_ID',
    'SES_SECRET_ACCESS_KEY',
    'EMAIL_EVENTS_SECRET',
    'EMAIL_EVENTS_TOPIC_ARN'
  ]

  it('lists every name in the example, all optional', () => {
    for (const name of names) {
      assert.ok(parseEnvFile(example).has(name), `${name} in the example`)
      assert.ok(OPTIONAL.includes(name), `${name} is optional`)
    }
  })

  it('writes none of them, nor SITE_URL, for a deployment that sets none: it does what it did', () => {
    const values = serviceValues(example, full)
    for (const name of [...names, 'SITE_URL']) assert.doesNotMatch(values, new RegExp(`^${name}=`, 'm'))
  })

  it('passes them on, with the links of the emails: SITE_URL from the domain, with no pool at all', () => {
    const values = serviceValues(example, {
      ...full,
      ...sender,
      ...key,
      SES_CONFIGURATION_SET: 'events',
      EMAIL_EVENTS_SECRET: 'not-a-secret-either-0123456789abcdef',
      EMAIL_EVENTS_TOPIC_ARN: topic
    })

    for (const line of [
      'EMAIL_FROM=no-reply@example.com',
      'SES_REGION=eu-central-1',
      'SES_CONFIGURATION_SET=events',
      'SITE_URL=https://example.com'
    ])
      assert.ok(values.split('\n').includes(line), line)
    assert.match(values, /^SES_ACCESS_KEY_ID=AKIAEXAMPLE$/m)
    assert.match(values, /^EMAIL_EVENTS_SECRET=not-a-secret-either-0123456789abcdef$/m)
    assert.ok(values.split('\n').includes(`EMAIL_EVENTS_TOPIC_ARN=${topic}`))
  })

  it('writes SITE_URL once when the pool of Google is on too', () => {
    const values = serviceValues(example, {
      ...full,
      ...sender,
      COGNITO_DOMAIN: 'https://pool.auth.eu-central-1.amazoncognito.com'
    })
    assert.equal(values.split('\n').filter((line) => line.startsWith('SITE_URL=')).length, 1)
  })

  it('takes the sender without a key: a machine of AWS has a role to send with', () => {
    assert.doesNotMatch(serviceValues(example, { ...full, ...sender }), /SES_ACCESS_KEY_ID/)
  })

  it('takes the secret of the events with its topic and no sender: the route is there, and nothing is sent', () => {
    const secret = 'x'.repeat(43)
    assert.match(
      serviceValues(example, { ...full, EMAIL_EVENTS_SECRET: secret, EMAIL_EVENTS_TOPIC_ARN: topic }),
      new RegExp(`^EMAIL_EVENTS_SECRET=${secret}$`, 'm')
    )
  })

  for (const secret of ['x', 'a'.repeat(31), `${'a'.repeat(40)}@/:`]) {
    it(`refuses a secret of the events that does not fit an address (${secret.length} characters), with no value`, () => {
      assert.throws(
        () => serviceValues(example, { ...full, EMAIL_EVENTS_SECRET: secret, EMAIL_EVENTS_TOPIC_ARN: topic }),
        (error) => {
          assert.match(error.message, /EMAIL_EVENTS_SECRET is at least 32/)
          assert.doesNotMatch(error.message, /aaaa/)
          return true
        }
      )
    })
  }

  for (const [what, env, message] of [
    ['an address with no region', { EMAIL_FROM: sender.EMAIL_FROM }, /SES_REGION is missing/],
    ['a region with no address', { SES_REGION: sender.SES_REGION }, /EMAIL_FROM is missing/],
    ['a set with no sender', { SES_CONFIGURATION_SET: 'events' }, /set with EMAIL_FROM and SES_REGION/],
    ['a key with no sender', key, /set with EMAIL_FROM and SES_REGION/],
    [
      'the id of the key alone',
      { ...sender, SES_ACCESS_KEY_ID: key.SES_ACCESS_KEY_ID },
      /SES_SECRET_ACCESS_KEY is missing/
    ],
    [
      'the secret of the key alone',
      { ...sender, SES_SECRET_ACCESS_KEY: key.SES_SECRET_ACCESS_KEY },
      /SES_ACCESS_KEY_ID is missing/
    ],
    ['an address that is none', { ...sender, EMAIL_FROM: 'not an address' }, /EMAIL_FROM is an address/],
    [
      'the secret of the events with no topic, which would leave the route open',
      { EMAIL_EVENTS_SECRET: 'x'.repeat(43) },
      /EMAIL_EVENTS_TOPIC_ARN is missing/
    ],
    ['a topic with no secret', { EMAIL_EVENTS_TOPIC_ARN: topic }, /EMAIL_EVENTS_SECRET is missing/],
    [
      'a topic that is no ARN',
      { EMAIL_EVENTS_SECRET: 'x'.repeat(43), EMAIL_EVENTS_TOPIC_ARN: 'quaerentor-production-email-events' },
      /EMAIL_EVENTS_TOPIC_ARN is an SNS topic ARN/
    ],
    [
      'a topic in another region than SES',
      {
        ...sender,
        EMAIL_EVENTS_SECRET: 'x'.repeat(43),
        EMAIL_EVENTS_TOPIC_ARN: topic.replace('eu-central-1', 'eu-west-1')
      },
      /in the region of SES_REGION/
    ],
    ['a region that is none', { ...sender, SES_REGION: 'europe' }, /SES_REGION is an AWS region/]
  ]) {
    it(`refuses ${what}, naming the name and never a value`, () => {
      assert.throws(
        () => serviceValues(example, { ...full, ...env }),
        (error) => {
          assert.match(error.message, message)
          assert.doesNotMatch(error.message, /AKIAEXAMPLE|not-a-secret/)
          return true
        }
      )
    })
  }

  it('leaves out the spaces and the line end that a pasted value carries', () => {
    const folder = mkdtempSync(join(tmpdir(), 'env-'))
    const output = join(folder, 'values')
    const script = fileURLToPath(new URL('./env.mjs', import.meta.url))
    const env = { ...full, ...sender, EMAIL_FROM: ' no-reply@example.com\n', ...key, SES_REGION: 'eu-central-1\r\n' }
    const run = spawnSync(process.execPath, [script, output], { env, encoding: 'utf8' })
    const text = run.status === 0 ? readFileSync(output, 'utf8') : ''
    rmSync(folder, { recursive: true, force: true })

    assert.equal(run.status, 0, run.stderr)
    assert.match(text, /^EMAIL_FROM=no-reply@example.com$/m)
    assert.match(text, /^SES_REGION=eu-central-1$/m)
  })
})

describe('the payment gateway (task 17.14)', () => {
  const TEST = { CREEM_TEST_API_KEY: 'creem_test_k', CREEM_TEST_WEBHOOK_SECRET: 'whsec_t' }
  const LIVE = { CREEM_LIVE_API_KEY: 'creem_k', CREEM_LIVE_WEBHOOK_SECRET: 'whsec_l' }
  const lines = (env) =>
    serviceValues(example, { ...full, ...env })
      .trim()
      .split('\n')

  it('names the four values, and none of them is needed: with none the service is deployed and sells nothing', () => {
    for (const name of [...Object.keys(TEST), ...Object.keys(LIVE)]) {
      assert.ok(names.includes(name), `${name} is in the example file`)
      assert.ok(OPTIONAL.includes(name), `${name} may be left out`)
    }
    assert.ok(!lines({}).some((line) => line.startsWith('CREEM_')))
  })

  it('sends the test store alone, which is what production gets at 0.3.0, and the live store never with it', () => {
    const sent = lines(TEST)

    assert.ok(sent.includes('CREEM_TEST_API_KEY=creem_test_k'))
    assert.ok(sent.includes('CREEM_TEST_WEBHOOK_SECRET=whsec_t'))
    assert.ok(!sent.some((line) => line.startsWith('CREEM_LIVE_')))
  })

  it('sends both stores', () => {
    assert.equal(lines({ ...TEST, ...LIVE }).filter((line) => line.startsWith('CREEM_')).length, 4)
  })

  it('refuses one value of a store without the other, naming the missing one', () => {
    assert.throws(() => lines({ CREEM_TEST_API_KEY: TEST.CREEM_TEST_API_KEY }), /CREEM_TEST_WEBHOOK_SECRET is missing/)
    assert.throws(() => lines({ CREEM_TEST_WEBHOOK_SECRET: 'x' }), /CREEM_TEST_API_KEY is missing/)
    assert.throws(() => lines({ CREEM_LIVE_API_KEY: 'creem_k' }), /CREEM_LIVE_WEBHOOK_SECRET is missing/)
    assert.throws(() => lines({ CREEM_LIVE_WEBHOOK_SECRET: 'x' }), /CREEM_LIVE_API_KEY is missing/)
  })

  it('refuses a key in the wrong store’s place, without the key in the message', () => {
    const wrong = 'creem_test_never_shown'

    assert.throws(
      () => lines({ ...LIVE, CREEM_LIVE_API_KEY: wrong }),
      (error) =>
        /CREEM_LIVE_API_KEY holds a key of the test store/.test(error.message) && !error.message.includes(wrong)
    )
    assert.throws(
      () => lines({ ...TEST, CREEM_TEST_API_KEY: 'creem_live_1' }),
      /CREEM_TEST_API_KEY holds a key of the live store/
    )
  })

  it('refuses one secret for both stores', () => {
    assert.throws(
      () => lines({ ...TEST, ...LIVE, CREEM_LIVE_WEBHOOK_SECRET: TEST.CREEM_TEST_WEBHOOK_SECRET }),
      /are the same: each store signs with its own/
    )
  })

  it('keeps the prefix that the API checks at its start: one constant in both places', () => {
    const read = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')
    const prefix = (text) => /CREEM_TEST_KEY_PREFIX = '([^']+)'/.exec(text)?.[1]

    assert.equal(
      prefix(read('./env.mjs')),
      prefix(read('../../packages/modules/src/billing/infrastructure/create-payment-gateway.ts'))
    )
  })
})
