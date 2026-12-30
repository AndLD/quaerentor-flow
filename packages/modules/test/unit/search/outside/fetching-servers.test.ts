import {
  FEEDS_SOURCE,
  isServerName,
  MAIN_ALONE,
  mainReads,
  mayLeaveTheMainServer,
  mayRead,
  readingNameOf,
  reads,
  serverAddressProblem
} from '../../../../src/search/domain/fetching-servers.js'

const server = { name: 'second', address: 'http://fetcher:3003', publicAddress: 'x', sealedSecret: 's', paused: false }

describe('what the fetching servers read', () => {
  it('names a source by its own name when it has one, and every other as the feeds and sites of any address', () => {
    expect(readingNameOf('google-news')).toBe('google-news')
    expect(readingNameOf('news.example')).toBe(FEEDS_SOURCE)
    expect(readingNameOf('tavily')).toBe(FEEDS_SOURCE)
  })

  it('reads all, only the sources named, or all but those named', () => {
    expect(reads({ kind: 'all' }, 'news.example')).toBe(true)
    expect(reads({ kind: 'only', sources: ['google-news'] }, 'google-news')).toBe(true)
    expect(reads({ kind: 'only', sources: ['google-news'] }, 'news.example')).toBe(false)
    expect(reads({ kind: 'only', sources: ['feeds'] }, 'news.example')).toBe(true)
    expect(reads({ kind: 'except', sources: ['google-news'] }, 'google-news')).toBe(false)
    expect(reads({ kind: 'except', sources: ['google-news'] }, 'news.example')).toBe(true)
  })

  it('lets the main server read everything with no rule, and a server of the list nothing with none or while paused', () => {
    const snapshot = { ...MAIN_ALONE, version: 1, servers: [server], rules: {} }

    expect(mainReads(snapshot, 'google-news')).toBe(true)
    expect(mayRead(snapshot, server, 'google-news')).toBe(false)
    expect(mayRead({ ...snapshot, rules: { second: { kind: 'all' } } }, server, 'google-news')).toBe(true)
    expect(
      mayRead({ ...snapshot, rules: { second: { kind: 'all' } } }, { ...server, paused: true }, 'google-news')
    ).toBe(false)
    expect(
      mainReads({ ...snapshot, rules: { main: { kind: 'except', sources: ['google-news'] } } }, 'google-news')
    ).toBe(false)
  })
})

describe('what may leave the main server', () => {
  const plain = { method: 'GET', headers: { accept: 'text/xml', 'User-Agent': 'x' } } as const

  it('lets a plain read go', () => {
    expect(mayLeaveTheMainServer(plain)).toBe(true)
  })

  it('keeps on the main server a request with a key, with the values of keys, with a body or with a header that may hold a secret', () => {
    expect(mayLeaveTheMainServer({ ...plain, key: 'id' })).toBe(false)
    expect(mayLeaveTheMainServer({ ...plain, keys: ['k'] })).toBe(false)
    expect(mayLeaveTheMainServer({ ...plain, method: 'POST', body: { a: 'b' } })).toBe(false)
    expect(mayLeaveTheMainServer({ ...plain, headers: { authorization: 'Bearer k' } })).toBe(false)
    expect(mayLeaveTheMainServer({ ...plain, headers: { 'X-Api-Key': 'k' } })).toBe(false)
    expect(mayLeaveTheMainServer({ ...plain, keys: [] })).toBe(true)
    // A POST is a user's, and a fetching server fetches by GET alone
    expect(mayLeaveTheMainServer({ ...plain, method: 'POST' })).toBe(false)
  })
})

describe('the names and the addresses of the fetching servers', () => {
  it('takes a name of lower case letters, digits and dashes, never `main`', () => {
    expect(isServerName('reader-2')).toBe(true)
    for (const bad of ['main', 'Reader', '2fast', 'a_b', '', 'a'.repeat(41)]) expect(isServerName(bad)).toBe(false)
  })

  it('takes a plain address only on the network of the deployment, TLS anywhere else, and no user, path or query', () => {
    expect(serverAddressProblem('http://fetcher:3003')).toBeUndefined()
    expect(serverAddressProblem('https://fetch.example.org:8443')).toBeUndefined()
    expect(serverAddressProblem('http://fetch.example.org:3003')).toMatch(/TLS/)
    expect(serverAddressProblem('http://10.0.0.5:3003')).toMatch(/TLS/)
    expect(serverAddressProblem('ftp://fetcher')).toMatch(/neither/)
    expect(serverAddressProblem('https://u:p@fetch.example.org')).toMatch(/user/)
    expect(serverAddressProblem('https://fetch.example.org/a')).toMatch(/path/)
    expect(serverAddressProblem('nonsense')).toMatch(/cannot be read/)
  })
})
