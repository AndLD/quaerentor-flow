import {
  FEEDS_SOURCE,
  fetcherAddressProblem,
  type FetchingSnapshot,
  isMachineAddress,
  isServerName,
  MAIN_ALONE,
  mainReads,
  addressMayHoldKey,
  mayLeaveTheMainServer,
  mayRead,
  readingNameOf,
  reads,
  type ReadsRule,
  serverAddressProblem,
  unreadOf
} from '../../../../src/search/domain/fetching-servers.js'

const server = {
  name: 'second',
  address: 'http://fetcher:3003',
  publicAddress: 'x',
  sealedSecret: 's',
  paused: false,
  checked: true,
  certificateFingerprint: null
}

describe('what the fetching servers read', () => {
  it('names a source by its own name when it has one, and every other as the feeds and sites of any address', () => {
    expect(readingNameOf('google-news')).toBe('google-news')
    expect(readingNameOf('bing-news')).toBe('bing-news')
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

describe('an address that may hold a key of its reader (28.3)', () => {
  const feed = { method: 'GET', headers: { accept: 'text/xml' } } as const

  it.each([
    'https://news.example/feed?token=abc',
    'https://news.example/feed?format=rss',
    'https://news.example/feed#key',
    'https://user:pass@news.example/feed',
    'https://news.example/private/3f9a8b7c6d5e4f3a2b1c0d9e/feed.xml',
    'https://news.example/u/Kx9-TqL2_mZ8vB4nR7wY1cD/rss'
  ])('keeps %s on the main server', (url) => {
    expect(addressMayHoldKey(url)).toBe(true)
    expect(mayLeaveTheMainServer({ ...feed, url })).toBe(false)
  })

  it.each([
    'https://news.example/rss',
    'https://news.example/news/feed.xml',
    'https://news.example/feeds/ukraine-politics-and-economy-news',
    'https://news.example/rss/2026/12/30'
  ])('lets the bare address %s go', (url) => {
    expect(addressMayHoldKey(url)).toBe(false)
    expect(mayLeaveTheMainServer({ ...feed, url })).toBe(true)
  })

  it('keeps an address that cannot be read on the main server', () => {
    expect(addressMayHoldKey('not an address')).toBe(true)
  })

  it('lets Google News go with the query of its search, and the service’s own read of a page of the library with any', () => {
    expect(mayLeaveTheMainServer({ ...feed, url: 'https://news.google.com/rss/search?q=news&hl=uk' })).toBe(true)
    expect(mayLeaveTheMainServer({ ...feed, url: 'https://news.example/?feed=rss2', own: true })).toBe(true)
    // A request that carries a key stays, whatever its address
    expect(mayLeaveTheMainServer({ ...feed, url: 'https://news.example/rss', own: true, key: 'id' })).toBe(false)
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

describe('what 28.10 adds to the rules of the servers', () => {
  const machine = { names: new Set(['quaerentor-vm']), addresses: new Set(['10.0.0.5']) }
  const checked = { ...server, checked: true, certificateFingerprint: null }

  it('gives a source to a server only when it has passed a check', () => {
    const snapshot = {
      version: 1,
      servers: [{ ...checked, checked: false }],
      rules: { second: { kind: 'all' as const } }
    }
    expect(mayRead(snapshot, snapshot.servers[0] as never, 'google-news')).toBe(false)
    expect(mayRead({ ...snapshot, servers: [checked] }, checked, 'google-news')).toBe(true)
  })

  it('names the sources that no server reads, in the order of the list, from the main server and the others that may read them', () => {
    const snapshot = (rules: Record<string, ReadsRule>, paused = false): FetchingSnapshot => ({
      version: 1,
      servers: [{ ...checked, paused }],
      rules
    })
    expect(unreadOf(snapshot({}))).toEqual([])
    expect(unreadOf(snapshot({ main: { kind: 'only', sources: [] } }))).toEqual(['google-news', 'bing-news', 'feeds'])
    expect(
      unreadOf(snapshot({ main: { kind: 'only', sources: [] }, second: { kind: 'only', sources: ['feeds'] } }))
    ).toEqual(['google-news', 'bing-news'])
    // A paused server reads nothing, and so leaves the sources it alone reads with no server
    expect(unreadOf(snapshot({ main: { kind: 'only', sources: [] }, second: { kind: 'all' } }, true))).toEqual([
      'google-news',
      'bing-news',
      'feeds'
    ])
  })

  it('refuses the address of the main server and of the machine itself, in every way it may be written', () => {
    const problem = (address: string): string | undefined => fetcherAddressProblem(address, machine)
    expect(problem('http://fetcher:3003')).toBeUndefined()
    expect(problem('https://fetch.example.org:8443')).toBeUndefined()
    expect(problem('https://203.0.113.9')).toBeUndefined()
    for (const own of [
      'http://api:3001',
      'http://runner:3002',
      'http://redis:6379',
      'http://postgres:5432',
      'http://web:3000'
    ]) {
      expect(problem(own)).toBe('address-main')
    }
    for (const machineOwn of [
      'http://localhost:3003',
      'https://localhost',
      'https://app.localhost',
      'http://127.0.0.1:3003',
      'https://127.5.5.5',
      'http://0.0.0.0:3003',
      'https://[::1]:8443',
      'https://[::]',
      'https://[::ffff:127.0.0.1]',
      'https://169.254.169.254',
      'https://[fe80::1]',
      'http://quaerentor-vm:3003',
      'https://QUAERENTOR-VM',
      'https://10.0.0.5'
    ]) {
      expect(problem(machineOwn)).toBe('address-machine')
    }
    expect(problem('https://fetch.example.org/a')).toBe('address-holds')
    expect(problem('https://u:p@fetch.example.org')).toBe('address-holds')
    expect(problem('http://fetch.example.org:3003')).toBe('address-needs-tls')
    expect(problem('ftp://fetcher')).toBe('address-not-web')
    expect(problem('nonsense')).toBe('address-unreadable')
  })

  it('says an address is the machine`s when it is a loopback, link-local or unspecified one, or one of its interfaces', () => {
    expect(isMachineAddress('127.0.0.1', machine)).toBe(true)
    expect(isMachineAddress('10.0.0.5', machine)).toBe(true)
    expect(isMachineAddress('10.0.0.6', machine)).toBe(false)
    expect(isMachineAddress('203.0.113.9', machine)).toBe(false)
    expect(isMachineAddress('2001:db8::1', machine)).toBe(false)
  })

  it('says the same of an IPv4 address of the machine written in IPv6 in any of its forms, which the text of an address may hold', () => {
    for (const written of ['::ffff:127.0.0.1', '::ffff:7f00:1', '::7f00:1', '64:ff9b::7f00:1', '::ffff:a00:5']) {
      expect(isMachineAddress(written, machine)).toBe(true)
      expect(fetcherAddressProblem(`https://[${written}]`, machine)).toBe('address-machine')
    }
    expect(isMachineAddress('::ffff:cb00:7109', machine)).toBe(false)
  })
})
