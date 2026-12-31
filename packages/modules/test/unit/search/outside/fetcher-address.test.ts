import {
  canonicalAddress,
  MachineConnectionGuard
} from '../../../../src/search/infrastructure/outside/fetcher-address.js'

const MACHINE = {
  names: new Set(['box']),
  addresses: new Set(['10.0.0.5', '2001:db8::5', 'fd00::1:0:5'])
}

/** What the services of the main server resolve to on the network of the compose file, by name. */
const SERVICES: Record<string, string[]> = { api: ['172.18.0.4'], redis: ['172.18.0.2', 'fd12::2'], web: [] }

describe('the address that a connection reached, written in any way', () => {
  it.each([
    ['127.0.0.1', '127.0.0.1'],
    ['::FFFF:127.0.0.1', '127.0.0.1'],
    ['::ffff:7f00:1', '127.0.0.1'],
    ['::127.0.0.1', '127.0.0.1'],
    ['64:ff9b::7f00:1', '127.0.0.1'],
    ['0:0:0:0:0:ffff:a00:5', '10.0.0.5'],
    ['[::1]', '::1'],
    ['0:0:0:0:0:0:0:1', '::1'],
    ['FE80::1%en0', 'fe80::1'],
    ['2001:DB8:0:0:0:0:0:5', '2001:db8::5'],
    ['not an address', 'not an address']
  ])('is the same as %s: %s', (written, canonical) => {
    expect(canonicalAddress(written)).toBe(canonical)
  })
})

describe('the guard of a connection to a fetching server', () => {
  const asked: string[] = []
  const guard = (now: () => number = () => 0): MachineConnectionGuard =>
    new MachineConnectionGuard({
      machine: () => MACHINE,
      resolve: (host) => {
        asked.push(host)
        return Promise.resolve(SERVICES[host] ?? [])
      },
      now
    })

  beforeEach(() => {
    asked.length = 0
  })

  it.each([
    '127.0.0.1',
    '127.1.2.3',
    '0.0.0.0',
    '169.254.169.254',
    '::1',
    '::',
    'fe80::1',
    '::ffff:127.0.0.1',
    '::ffff:7f00:1',
    '::ffff:169.254.169.254',
    '::ffff:a00:5',
    '::ffff:10.0.0.5',
    '::127.0.0.1',
    '64:ff9b::7f00:1',
    '10.0.0.5',
    '2001:DB8::5',
    'fd00:0:0:0:0:1:0:5'
  ])('refuses %s, which is the machine itself', async (remote) => {
    expect(await guard().problemOf('fetcher.example.com', remote)).toBe('address-machine')
  })

  it.each(['172.18.0.4', '::ffff:172.18.0.4', '172.18.0.2', 'fd12::2'])(
    'refuses %s, which is a service of the main server',
    async (remote) => {
      expect(await guard().problemOf('fetcher.example.com', remote)).toBe('address-main')
    }
  )

  it.each(['93.184.216.34', '::ffff:93.184.216.34', '2606:4700:4700::1111', '172.18.0.9', '10.0.0.6'])(
    'lets %s through',
    async (remote) => {
      expect(await guard().problemOf('fetcher.example.com', remote)).toBeUndefined()
    }
  )

  it('refuses a socket that has no remote address, which cannot be judged', async () => {
    expect(await guard().problemOf('fetcher.example.com', undefined)).toBe('address-machine')
    expect(await guard().problemOf('fetcher.example.com', '')).toBe('address-machine')
  })

  it.each(['127.0.0.1', '[::1]', 'localhost', 'LOCALHOST.', 'fetcher.localhost'])(
    'does not judge a server that is asked at %s: its text was judged when it was added, and a local one is allowed',
    async (host) => {
      expect(await guard().problemOf(host, '127.0.0.1')).toBeUndefined()
      expect(await guard().problemOf(host, '::1')).toBeUndefined()
    }
  )

  it('judges a name of the compose file by what it reached, and a name that is a service of the main server is refused', async () => {
    expect(await guard().problemOf('fetcher', '172.18.0.9')).toBeUndefined()
    expect(await guard().problemOf('fetcher', '172.18.0.4')).toBe('address-main')
    expect(await guard().problemOf('fetcher', '127.0.0.1')).toBe('address-machine')
  })

  it('asks what the services resolve to once in a minute, and not at each connection', async () => {
    let now = 0
    const kept = guard(() => now)

    await kept.problemOf('fetcher.example.com', '93.184.216.34')
    await kept.problemOf('fetcher.example.com', '93.184.216.35')
    const first = asked.length
    expect(asked.sort()).toEqual(['api', 'caddy', 'postgres', 'redis', 'runner', 'web'])

    now = 59_000
    await kept.problemOf('fetcher.example.com', '93.184.216.34')
    expect(asked).toHaveLength(first)

    now = 60_000
    await kept.problemOf('fetcher.example.com', '93.184.216.34')
    expect(asked).toHaveLength(first * 2)
  })

  it('reads the machine again at each connection, so that an interface that came up is known', async () => {
    let machine = MACHINE
    const changing = new MachineConnectionGuard({ machine: () => machine, resolve: () => Promise.resolve([]) })
    expect(await changing.problemOf('fetcher.example.com', '192.168.1.9')).toBeUndefined()

    machine = { ...MACHINE, addresses: new Set(['192.168.1.9']) }
    expect(await changing.problemOf('fetcher.example.com', '192.168.1.9')).toBe('address-machine')
  })
})
