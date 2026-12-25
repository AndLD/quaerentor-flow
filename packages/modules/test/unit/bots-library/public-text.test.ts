import { publicText, withoutKeys } from '../../../src/bots-library/application/public-text.js'

// The cleaning of the last posts of a public bot (25.4): what a model wrote from what the bot read may hold a key, an email, a channel or an address.

describe('the text of a post as the public may read it', () => {
  it.each([
    ['https://news.example/feed?key=SECRET#part', 'news.example'],
    ['ftp://user:pass@files.example/x', 'files.example'],
    ['https://www.example.org/a/KEY/b', 'example.org'],
    ['www.example.com/path?token=1', 'example.com'],
    ['t.me/mychannel', 't.me'],
    ['telegram.dog/mychannel', 't.me'],
    ['https://mychannel.t.me/5', 't.me'],
    ['tg:resolve?domain=mychannel', 't.me'],
    ['api.example.com/feed?api_key=SECRET', 'api.example.com'],
    ['//api.example.com/a?key=SECRET', 'api.example.com'],
    ['https://example.com/a?q=<b>&key=SECRET', 'example.com'],
    ['https://api.telegram.org/bot123456789:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/send', 'api.telegram.org']
  ])('cuts an address to its host: %s', (address, host) => {
    expect(publicText(`read ${address} today`)).toBe(`read ${host} today`)
  })

  it('names a link that has no host as a link', () => {
    expect(publicText('see file:///etc/passwd today')).toBe('see [link] today')
  })

  it('cleans the name of a channel, an email and the keys of other providers', () => {
    expect(publicText('join @mychannel now')).toBe('join [handle] now')
    expect(publicText('write to ann@example.com')).toBe('write to [email]')
    for (const key of [
      'sk-proj-abcdefghijklmnop1234',
      'ghp_abcdefghijklmnopqrstuv',
      'AKIAABCDEFGHIJKLMNOP',
      'Bearer abcdefgh12345',
      'token=abc123'
    ]) {
      expect(publicText(`use ${key} here`)).not.toMatch(/abc|AKIA|sk-|ghp_/)
    }
  })

  it('cleans what has the form of a key where it stands, and leaves plain words alone', () => {
    expect(withoutKeys('a key AIzaSyA1234567890abcdefghijklmnopqrstuv in a query')).toContain('[redacted]')
    expect(publicText('курс долара site:bank.gov.ua')).toBe('курс долара site:bank.gov.ua')
  })
})
