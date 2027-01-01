import { InMemoryFetcherStates } from '../../../../src/queue/index.js'
import { DataRequestFailed } from '../../../../src/search/application/guarded-fetcher.js'
import {
  BUSY_MS,
  DOWN_MS,
  FETCHING_KEPT_MS,
  FetchingChoice
} from '../../../../src/search/application/fetching-choice.js'
import {
  type OutsideTransport,
  TransportUnavailable,
  UNAVAILABLE
} from '../../../../src/search/application/outside-transport.js'
import type { FetchingServer, FetchingSnapshot, ReadsRule } from '../../../../src/search/domain/fetching-servers.js'

const silent = { debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined }
const SPEC = { method: 'GET', url: 'https://news.example/rss', headers: {} } as const

const entry = (name: string, publicAddress = name, paused = false): FetchingServer => ({
  name,
  address: `http://${name}:3003`,
  publicAddress,
  sealedSecret: `sealed-${name}`,
  paused,
  checked: true,
  certificateFingerprint: null
})

describe('the choice of a fetching server', () => {
  let snapshot: FetchingSnapshot
  let now: number
  let reads: number
  let broken: boolean
  const transports = new Map<string, OutsideTransport & { fail?: Error; hold?: Promise<void> }>()
  /** Who may fetch, by name and not in the order of this ask, which begins with a different one each time. */
  const names = (choice: FetchingChoice, source: string, mainOnly = false): string[] =>
    ordered(choice, source, mainOnly).sort()
  const ordered = (choice: FetchingChoice, source: string, mainOnly = false): string[] =>
    choice.candidatesOf(source, { mainOnly }).map(({ address }) => address)
  const at = (choice: FetchingChoice, address: string): OutsideTransport =>
    choice.candidatesOf('news.example').find((transport) => transport.address === address) as OutsideTransport

  const choice = (
    extra: { builtInOnly?: boolean; openable?: (name: string) => boolean; states?: InMemoryFetcherStates } = {}
  ): FetchingChoice =>
    new FetchingChoice({
      store: {
        read: () => {
          reads += 1
          return broken ? Promise.reject(new Error('down')) : Promise.resolve(snapshot)
        }
      },
      main: { address: 'main', fetch: () => Promise.resolve({ status: 200, contentType: '', body: 'main' }) },
      transportOf: (server) => {
        if (extra.openable?.(server.name) === false) throw new Error('does not open')
        const transport = {
          address: server.publicAddress,
          fetch: async (): Promise<{ status: number; contentType: string; body: string }> => {
            const kept = transports.get(server.name)
            if (kept?.hold !== undefined) await kept.hold
            if (kept?.fail !== undefined) throw kept.fail
            return { status: 200, contentType: '', body: server.name }
          }
        }
        transports.set(server.name, transport)
        return transport
      },
      log: silent,
      now: () => now,
      ...(extra.builtInOnly !== undefined && { builtInOnly: extra.builtInOnly }),
      ...(extra.states !== undefined && { states: extra.states })
    })

  const rules = (value: Record<string, ReadsRule>): Record<string, ReadsRule> => value

  beforeEach(() => {
    snapshot = { version: 1, servers: [entry('second'), entry('third')], rules: {} }
    now = 1_000_000
    reads = 0
    broken = false
    transports.clear()
  })

  it('has the main server alone before anything is read, and while the list has no rule for the others', async () => {
    const one = choice()

    expect(names(one, 'news.example')).toEqual(['main'])
    await one.refresh()
    expect(names(one, 'news.example')).toEqual(['main'])
  })

  it('gives each source to the servers whose rule lets them read it, the main server first', async () => {
    snapshot = {
      ...snapshot,
      rules: rules({
        main: { kind: 'except', sources: ['google-news'] },
        second: { kind: 'only', sources: ['google-news'] },
        third: { kind: 'all' }
      })
    }
    const one = choice()
    await one.refresh()

    expect(names(one, 'google-news')).toEqual(['second', 'third'])
    expect(names(one, 'news.example')).toEqual(['main', 'third'])
  })

  it('leaves out a paused server, and gives a request that holds a key to the main server alone, though its rule leaves the source out', async () => {
    snapshot = {
      ...snapshot,
      servers: [entry('second', 'second', true), entry('third')],
      rules: rules({ main: { kind: 'except', sources: ['feeds'] }, second: { kind: 'all' }, third: { kind: 'all' } })
    }
    const one = choice()
    await one.refresh()

    expect(names(one, 'news.example')).toEqual(['third'])
    expect(names(one, 'news.example', true)).toEqual(['main'])
  })

  it('puts first the server with the fewest requests on their way, and has those with as many take turns', async () => {
    snapshot = { ...snapshot, rules: rules({ second: { kind: 'all' }, third: { kind: 'all' } }) }
    const one = choice()
    await one.refresh()
    let release = (): void => undefined
    const second = at(one, 'second')
    transports.set('second', {
      ...(transports.get('second') as OutsideTransport),
      hold: new Promise((resolve) => (release = resolve))
    })

    const running = second.fetch(SPEC)
    for (let ask = 0; ask < 4; ask += 1) expect(ordered(one, 'news.example').at(-1)).toBe('second')
    release()
    await running
    // None on its way: each ask begins with the next
    const firsts = [0, 1, 2, 3, 4, 5].map(() => ordered(one, 'news.example')[0])
    expect(new Set(firsts)).toEqual(new Set(['main', 'second', 'third']))
  })

  it('leaves out a server that could not take a request for ten seconds, and tries it again after', async () => {
    snapshot = { ...snapshot, rules: rules({ second: { kind: 'all' } }) }
    const one = choice()
    await one.refresh()
    transports.set('second', {
      ...(transports.get('second') as OutsideTransport),
      fail: new TransportUnavailable('second', 'no connection')
    })
    const second = at(one, 'second')

    await expect(second.fetch(SPEC)).rejects.toBeInstanceOf(TransportUnavailable)
    expect(names(one, 'news.example')).toEqual(['main'])
    now += DOWN_MS - 1
    expect(names(one, 'news.example')).toEqual(['main'])
    now += 1
    expect(names(one, 'news.example')).toEqual(['main', 'second'])
  })

  it('leaves out a server whose connection reached the machine itself as one that did not answer, and tells the page that it did not', async () => {
    snapshot = { ...snapshot, rules: rules({ second: { kind: 'all' } }) }
    const states = new InMemoryFetcherStates(() => now)
    const one = choice({ states })
    await one.refresh()
    transports.set('second', {
      ...(transports.get('second') as OutsideTransport),
      fail: new TransportUnavailable('second', 'reached this machine', false, UNAVAILABLE.Address)
    })

    await expect(at(one, 'second').fetch(SPEC)).rejects.toMatchObject({ kind: UNAVAILABLE.Address })

    expect(names(one, 'news.example')).toEqual(['main'])
    expect((await states.all()).get('second')?.answers).toBe(false)
  })

  it('does not leave out a server for a request that failed after it was sent', async () => {
    snapshot = { ...snapshot, rules: rules({ second: { kind: 'all' } }) }
    const one = choice()
    await one.refresh()
    transports.set('second', {
      ...(transports.get('second') as OutsideTransport),
      fail: new DataRequestFailed('503', 503)
    })
    const second = at(one, 'second')

    await expect(second.fetch(SPEC)).rejects.toBeInstanceOf(DataRequestFailed)
    expect(names(one, 'news.example')).toEqual(['main', 'second'])
  })

  it('takes a change of the list from the next read, once in a while and not for each request, and at once after `forget`', async () => {
    const one = choice()
    await one.refresh()
    await one.refresh()
    expect(reads).toBe(1)

    snapshot = { ...snapshot, version: 2, rules: rules({ second: { kind: 'all' } }) }
    now += FETCHING_KEPT_MS - 1
    await one.refresh()
    expect(names(one, 'news.example')).toEqual(['main'])
    now += 1
    // The read that this refresh starts runs behind the request: the request that comes after it goes by the new list
    await one.refresh()
    await Promise.resolve()
    await Promise.resolve()
    expect(names(one, 'news.example')).toEqual(['main', 'second'])

    snapshot = { ...snapshot, version: 3, rules: rules({}) }
    one.forget()
    await one.refresh()
    expect(names(one, 'news.example')).toEqual(['main'])
  })

  it('goes on with the last list when it cannot be read, and with the main server alone when it never was', async () => {
    broken = true
    const never = choice()
    await never.refresh()
    expect(names(never, 'news.example')).toEqual(['main'])

    broken = false
    snapshot = { ...snapshot, rules: rules({ second: { kind: 'all' } }) }
    const one = choice()
    await one.refresh()
    broken = true
    now += FETCHING_KEPT_MS
    await one.refresh()
    await Promise.resolve()
    expect(names(one, 'news.example')).toEqual(['main', 'second'])
  })

  it('keeps what it knows of a server while its entry stays as it was, and begins again with one that changed', async () => {
    snapshot = { ...snapshot, rules: rules({ second: { kind: 'all' } }) }
    const one = choice()
    await one.refresh()
    const before = at(one, 'second')
    one.forget()
    await one.refresh()
    const same = at(one, 'second')
    expect(same).toBe(before)

    snapshot = { ...snapshot, servers: [{ ...entry('second'), sealedSecret: 'sealed-again' }, entry('third')] }
    one.forget()
    await one.refresh()
    const changed = at(one, 'second')
    expect(changed).not.toBe(before)
  })

  it('leaves out a server whose secret does not open in this process, and reads built in where it holds no key at all', async () => {
    snapshot = { ...snapshot, rules: rules({ second: { kind: 'all' }, third: { kind: 'all' } }) }
    const one = choice({ openable: (name) => name !== 'second' })
    await one.refresh()
    expect(names(one, 'news.example')).toEqual(['main', 'third'])

    const api = choice({ builtInOnly: true })
    await api.refresh()
    expect(names(api, 'news.example')).toEqual(['main'])
    expect(reads).toBe(1)
  })

  it('leaves out a server that is full for a second only, and says that a server that the rules give the source is out for now', async () => {
    snapshot = { ...snapshot, rules: rules({ second: { kind: 'all' }, main: { kind: 'only', sources: [] } }) }
    const one = choice()
    await one.refresh()
    transports.set('second', {
      ...(transports.get('second') as OutsideTransport),
      fail: new TransportUnavailable('second', 'it is full', true)
    })
    const second = at(one, 'second')

    expect(one.outForNow('news.example')).toBe(false)
    await expect(second.fetch(SPEC)).rejects.toBeInstanceOf(TransportUnavailable)
    expect(names(one, 'news.example')).toEqual([])
    expect(one.outForNow('news.example')).toBe(true)
    expect(one.outForNow('news.example', { mainOnly: true })).toBe(false)
    now += BUSY_MS
    expect(names(one, 'news.example')).toEqual(['second'])
    expect(one.outForNow('news.example')).toBe(false)
  })

  it('reads a rule of the server by its own name, though the name is one that every object has', async () => {
    snapshot = { version: 1, servers: [entry('constructor')], rules: rules({}) }
    const one = choice()
    await one.refresh()

    expect(names(one, 'news.example')).toEqual(['main'])
  })

  describe('what the page of the admins is told of each server (28.5)', () => {
    const seen = async (states: InMemoryFetcherStates, name: string): Promise<boolean | undefined> =>
      (await states.all()).get(name)?.answers

    it('says a server answers once a request of it was answered, and does not once it was never sent, and that it answers again after', async () => {
      snapshot = { ...snapshot, rules: rules({ second: { kind: 'all' } }) }
      const states = new InMemoryFetcherStates(() => now)
      const one = choice({ states })
      await one.refresh()
      const second = at(one, 'second')
      expect(await seen(states, 'second')).toBeUndefined()

      await second.fetch(SPEC)
      expect(await seen(states, 'second')).toBe(true)

      const held = transports.get('second') as { fail?: Error }
      held.fail = new TransportUnavailable('second', 'no answer')
      await expect(second.fetch(SPEC)).rejects.toBeInstanceOf(TransportUnavailable)
      expect(await seen(states, 'second')).toBe(false)

      delete held.fail
      now += DOWN_MS
      await at(one, 'second').fetch(SPEC)
      expect(await seen(states, 'second')).toBe(true)
    })

    it('counts a request that the site refused or that failed as answered by the server', async () => {
      snapshot = { ...snapshot, rules: rules({ second: { kind: 'all' } }) }
      const states = new InMemoryFetcherStates(() => now)
      const one = choice({ states })
      await one.refresh()
      const second = at(one, 'second')
      const held = transports.get('second') as { fail?: Error }
      held.fail = new DataRequestFailed('no-answer')

      await expect(second.fetch(SPEC)).rejects.toBeInstanceOf(DataRequestFailed)

      expect(await seen(states, 'second')).toBe(true)
    })

    it('never says anything of the main server, which is no row of the list', async () => {
      const states = new InMemoryFetcherStates(() => now)
      const one = choice({ states })
      await one.refresh()

      await at(one, 'main').fetch(SPEC)

      expect([...(await states.all()).keys()]).toEqual([])
    })
  })
})
