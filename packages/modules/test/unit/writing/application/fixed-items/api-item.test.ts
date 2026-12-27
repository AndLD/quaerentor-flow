import { dataRequestOf } from '../../../../../src/writing/application/fixed-items/api-item.js'

const date = { at: new Date('2026-12-12T10:00:00Z'), timeZone: 'Europe/Kyiv' }
const request = { id: 'main', method: 'GET' as const, url: 'https://api.test/{secret:KEY}', query: {}, headers: {} }

describe('the data request of a fixed item with secrets (I-196)', () => {
  it('has no body for a GET and takes a header whose value is a variable', () => {
    expect(dataRequestOf({ ...request, headers: { 'X-Key': '{secret:KEY}' } }, date, { KEY: 'the-key-value' })).toEqual(
      {
        method: 'GET',
        url: 'https://api.test/the-key-value',
        headers: { 'X-Key': 'the-key-value' },
        keys: ['the-key-value']
      }
    )
  })

  it('refuses an address that puts a value in its host or its credentials, as the filled address reads', () => {
    for (const url of ['https://{secret:KEY}.evil.test/', 'https://user:{secret:KEY}@evil.test/']) {
      expect(() => dataRequestOf({ ...request, url }, date, { KEY: 'the-key-value' })).toThrow('host')
    }
  })

  it('leaves a name that has no value as written, which the caller has refused before', () => {
    expect(dataRequestOf({ ...request, query: { a: '{secret:OTHER}' } }, date, { KEY: 'the-key-value' }).url).toBe(
      'https://api.test/the-key-value?a=%7Bsecret%3AOTHER%7D'
    )
  })
})
