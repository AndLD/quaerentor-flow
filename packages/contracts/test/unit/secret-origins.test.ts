import { isOrigin, originOfRequest, secretOriginsOf } from '../../src/bots/secrets-of-requests.js'
import { requestSecretSchema } from '../../src/index.js'

const request = (
  id: string,
  url: string,
  secret: string | null
): { id: string; url: string; query: Record<string, string>; headers: Record<string, string> } => ({
  id,
  url,
  query: {},
  headers: secret === null ? {} : { 'X-Key': `{secret:${secret}}` }
})

describe('the origin that a request sends a secret to (22.2)', () => {
  it('is the scheme, the host and the port that is not the default, as a browser writes them', () => {
    expect(originOfRequest('https://Rates.Example/v1/{date:yyyy}?k={secret:KEY}')).toBe('https://rates.example')
    expect(originOfRequest('https://rates.example:443/a')).toBe('https://rates.example')
    expect(originOfRequest('https://rates.example:8443/a')).toBe('https://rates.example:8443')
    expect(originOfRequest('https://user:pass@rates.example/a')).toBe('https://rates.example')
  })

  it('is none for an address that cannot be read or is not HTTPS', () => {
    expect(originOfRequest('not an address')).toBeNull()
    expect(originOfRequest('http://rates.example/a')).toBeNull()
    expect(originOfRequest('ftp://rates.example/a')).toBeNull()
  })

  it('tells a written origin that a request can have', () => {
    expect(isOrigin('https://rates.example')).toBe(true)
    expect(isOrigin('https://rates.example:8443')).toBe(true)
    for (const text of [
      'http://rates.example',
      'https://rates.example/',
      'https://rates.example/a',
      'https://rates.example:443',
      'https://Rates.example',
      'rates.example',
      '',
      'https://u@rates.example'
    ]) {
      expect([text, isOrigin(text)]).toEqual([text, false])
    }
  })

  it('is listed once for each secret with the origins of the requests that use it, in order', () => {
    const configuration: Parameters<typeof secretOriginsOf>[0] = {
      topics: [
        {
          fixedItems: [
            {
              kind: 'api' as const,
              id: 'a',
              requests: [
                request('r1', 'https://rates.example/v1', 'KEY'),
                request('r2', 'https://other.example:8443/x', 'KEY'),
                request('r3', 'https://rates.example/v2', 'KEY'),
                request('r4', 'https://rates.example/v3', null),
                request('r5', 'http://insecure.example/', 'LOST')
              ]
            },
            { kind: 'search' as const }
          ]
        }
      ]
    }

    expect(secretOriginsOf(configuration)).toEqual([
      { name: 'KEY', origins: ['https://rates.example', 'https://other.example:8443'] },
      { name: 'LOST', origins: [] }
    ])
  })
})

describe('what a user gives a secret (22.2)', () => {
  const value = 'a-key-of-the-api-1234'

  it('is a value and the origins it is given for, at most ten', () => {
    expect(requestSecretSchema.safeParse({ value, origins: [] }).success).toBe(true)
    expect(requestSecretSchema.safeParse({ value, origins: ['https://rates.example'] }).success).toBe(true)
    const many = Array.from({ length: 11 }, (_, index) => `https://h${String(index)}.example`)
    expect(requestSecretSchema.safeParse({ value, origins: many }).success).toBe(false)
  })

  it('refuses what is not an origin, and a value with no origins named', () => {
    for (const origins of [['http://rates.example'], ['https://rates.example/path'], ['rates.example'], [1]]) {
      expect(requestSecretSchema.safeParse({ value, origins }).success).toBe(false)
    }
    expect(requestSecretSchema.safeParse({ value }).success).toBe(false)
  })
})
