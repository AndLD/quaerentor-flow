import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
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
