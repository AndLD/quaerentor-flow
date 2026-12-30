import { readEnvironment } from '@quaerentor/kernel'
import { fetcherEnvironmentSchema } from '../../src/fetcher-environment.js'

const SECRET = 'a-secret-that-is-long-enough-to-be-one'

describe("the fetching server's environment", () => {
  it('needs the secret, long enough, and nothing of the store, the queue or the keys of the service', () => {
    expect(() => readEnvironment(fetcherEnvironmentSchema, {})).toThrow(/FETCHER_SECRET/)
    expect(() => readEnvironment(fetcherEnvironmentSchema, { FETCHER_SECRET: 'short' })).toThrow(/FETCHER_SECRET/)
    expect(readEnvironment(fetcherEnvironmentSchema, { FETCHER_SECRET: SECRET })).toMatchObject({
      FETCHER_PORT: 3003,
      FETCHER_HOST: '0.0.0.0',
      FETCHER_MAX_AT_ONCE: 20
    })
  })

  it('takes its port and its bound, and refuses a bound of none or too many', () => {
    expect(
      readEnvironment(fetcherEnvironmentSchema, {
        FETCHER_SECRET: SECRET,
        FETCHER_PORT: '4000',
        FETCHER_MAX_AT_ONCE: '5'
      })
    ).toMatchObject({ FETCHER_PORT: 4000, FETCHER_MAX_AT_ONCE: 5 })
    for (const value of ['0', '201']) {
      expect(() =>
        readEnvironment(fetcherEnvironmentSchema, { FETCHER_SECRET: SECRET, FETCHER_MAX_AT_ONCE: value })
      ).toThrow(/FETCHER_MAX_AT_ONCE/)
    }
  })

  it('takes the certificate and the key together or not at all', () => {
    const files = { FETCHER_TLS_CERT_FILE: '/tls/cert.pem', FETCHER_TLS_KEY_FILE: '/tls/key.pem' }

    expect(readEnvironment(fetcherEnvironmentSchema, { FETCHER_SECRET: SECRET, ...files })).toMatchObject(files)
    expect(() =>
      readEnvironment(fetcherEnvironmentSchema, { FETCHER_SECRET: SECRET, FETCHER_TLS_CERT_FILE: '/tls/cert.pem' })
    ).toThrow(/together/)
  })
})
