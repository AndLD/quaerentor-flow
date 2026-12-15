import { hintOf, REDACTED, SecretRefused, secretCleaner } from '../../src/index.js'

describe('the cleaning of secrets', () => {
  const clean = secretCleaner(['a-configured-key', 'short'])
  const token = `123456789:${'x'.repeat(35)}`

  it.each([
    ['a token in an address', 'GET /bot42:abc_def-1/send', `GET /bot${REDACTED}/send`],
    ['a token on its own', `token ${token}.`, `token ${REDACTED}.`],
    ['a PostgreSQL password', 'postgresql://news:p@ss@db:5432/x', `postgresql://news:${REDACTED}@db:5432/x`],
    ['a Redis password', 'redis://:local-stack@redis:6379', `redis://:${REDACTED}@redis:6379`],
    ['a MongoDB password', '"mongodb+srv://u:secret@host/db"', `"mongodb+srv://u:${REDACTED}@host/db"`],
    ['a key of the model', `key=AIza${'x'.repeat(35)}&q`, `key=${REDACTED}&q`],
    ['a key of the search', `"api_key":"tvly-${'y'.repeat(32)}"`, `"api_key":"${REDACTED}"`],
    ['a token of the identity provider', 'sent eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJ4In0.c2ln to', `sent ${REDACTED} to`],
    ['a configured key', 'key a-configured-key was refused', `key ${REDACTED} was refused`]
  ])('replaces %s', (_what, text, cleaned) => {
    expect(clean(text)).toBe(cleaned)
  })

  it('leaves ordinary text, and a placeholder too short to be a key', () => {
    expect(secretCleaner()('a short run at https://example.com:443/a')).toBe('a short run at https://example.com:443/a')
    expect(clean('short')).toBe('short')
  })
})

describe('a stored secret', () => {
  it('is shown by its last four characters only, and a record that does not open says why', () => {
    expect(hintOf('123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw')).toBe('…Dsaw')
    expect(new SecretRefused('made for another place')).toMatchObject({
      name: 'SecretRefused',
      message: 'The secret does not open: made for another place'
    })
  })
})
