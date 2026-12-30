import { FETCHER_PROBLEM } from '@quaerentor/contracts'
import { FETCHER_CHECK_OUTCOME, OUTSIDE_COUNTER } from '@quaerentor/kernel'
import {
  FetcherRefusal,
  FetchingServersAdmin,
  FetchingVersionChanged,
  ServerIsBusy,
  SourcesWouldBeUnread
} from '../../../src/admin-fetching-servers/application/fetching-servers-admin.js'
import { createDatabase, type Database, migrateDatabase } from '../../../src/database/index.js'
import {
  InMemoryFetcherChecks,
  InMemoryFetcherLoad,
  InMemoryFetcherStates,
  InMemoryOutsideCounts
} from '../../../src/queue/index.js'
import { fetcherSecretPlace } from '../../../src/search/domain/fetching-servers.js'
import { checkFetchingServer } from '../../../src/search/infrastructure/outside/fetcher-check.js'
import { PrismaFetchingServers } from '../../../src/search/infrastructure/outside/prisma-fetching-servers.js'
import { FakeCipher } from '../../support/fake-cipher.js'
import { silent, TestFetcher } from '../../support/search/fetcher-fixture.js'
import { createTestDatabase } from '../support/test-database.js'

const NOW = new Date('2026-12-30T12:00:00.000Z')
const only = (...sources: string[]): { kind: 'only'; sources: string[] } => ({ kind: 'only', sources })
const except = (...sources: string[]): { kind: 'except'; sources: string[] } => ({ kind: 'except', sources })

describe('the fetching servers in the admin area', () => {
  let database: Database
  let drop: () => Promise<void>
  let store: PrismaFetchingServers
  let admin: FetchingServersAdmin
  let checks: InMemoryFetcherChecks
  let load: InMemoryFetcherLoad
  let counts: InMemoryOutsideCounts
  let states: InMemoryFetcherStates
  let resolves: Record<string, string[]>
  let secrets: string[]
  const cipher = new FakeCipher()
  const fetchers: TestFetcher[] = []

  const registered = async (name = 'second'): Promise<TestFetcher> => {
    const fetcher = new TestFetcher(name, 'a-secret-that-was-made-by-the-test-'.padEnd(48, 'x'))
    await fetcher.start()
    fetchers.push(fetcher)
    // The fetching server is started with the secret that `add` showed
    secrets.push(fetcher.secret)
    return fetcher
  }

  /** Adds a server the way the page does, with the address of a fetching server that listens, whose secret is the one that the add showed. */
  const added = async (name = 'second'): Promise<TestFetcher> => {
    const fetcher = await registered(name)
    await admin.add({ name, address: `http://${name}:3003`, publicAddress: name })
    // The page refuses the address of the machine itself, which is where the fetching servers of the tests listen: the row is pointed at the real one
    await database.outsideFetcher.update({ where: { name }, data: { address: fetcher.address } })
    return fetcher
  }

  beforeAll(async () => {
    const test = await createTestDatabase('admin_fetching_servers')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    store = new PrismaFetchingServers(database)
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  beforeEach(() => {
    checks = new InMemoryFetcherChecks()
    load = new InMemoryFetcherLoad()
    counts = new InMemoryOutsideCounts()
    states = new InMemoryFetcherStates()
    resolves = {}
    secrets = []
    admin = new FetchingServersAdmin({
      store,
      encrypter: cipher,
      checks,
      states,
      load,
      counts,
      clock: { now: () => NOW },
      machine: () => ({ names: new Set(['quaerentor-vm']), addresses: new Set(['10.0.0.5']) }),
      resolve: (host) => Promise.resolve(resolves[host] ?? []),
      // The secret that the add shows is the one of the next fetching server of the test
      secret: () => secrets.shift() ?? 'a-secret-that-nobody-asked-for-'.padEnd(48, 'y')
    })
    // A runner that holds the key pair serves the checks
    checks.serve((ask) => checkFetchingServer({ store, cipher, states, log: silent }, ask))
  })

  afterEach(async () => {
    await Promise.all(fetchers.splice(0).map((fetcher) => fetcher.stop()))
    await database.outsideFetcher.deleteMany()
    await database.outsideFetchingRules.deleteMany()
  })

  const refusal = async (work: Promise<unknown>): Promise<string> => {
    const error = await work.then(
      () => undefined,
      (failure: unknown) => failure
    )
    expect(error).toBeInstanceOf(FetcherRefusal)
    return (error as FetcherRefusal).problem
  }

  it('lists the main server alone at first, reading everything, with the sources that a server reads by', async () => {
    const view = await admin.view()

    expect(view).toMatchObject({ version: 0, sources: ['google-news', 'bing-news', 'feeds'], now: NOW.toISOString() })
    expect(view.servers).toEqual([
      expect.objectContaining({
        name: 'main',
        main: true,
        address: null,
        paused: false,
        checked: true,
        reads: { kind: 'all' },
        open: 0
      })
    ])
  })

  describe('adding a server', () => {
    it('shows the secret and the command once, seals the secret, and never says it again', async () => {
      const result = await admin.add({ name: 'second', address: 'http://second:3003', publicAddress: '203.0.113.9' })

      expect(result.command).toContain(result.secret)
      expect(result.command).toContain('fetcher')
      const row = await database.outsideFetcher.findUniqueOrThrow({ where: { name: 'second' } })
      expect(row.sealedSecret).not.toContain(result.secret)
      expect(cipher.decrypt(row.sealedSecret, fetcherSecretPlace('second'))).toBe(result.secret)
      expect(JSON.stringify(await admin.view())).not.toContain(result.secret)
      expect(result.servers.servers[1]).toMatchObject({
        name: 'second',
        publicAddress: '203.0.113.9',
        checked: false,
        pinned: false,
        reads: null
      })
    })

    it('refuses a name that cannot name a server or that is taken, and writes nothing', async () => {
      await added()
      for (const name of ['main', 'Second', '2nd', 'a b', '']) {
        expect(await refusal(admin.add({ name, address: 'http://fetcher:3003', publicAddress: 'x' }))).toBe(
          FETCHER_PROBLEM.NameInvalid
        )
      }
      expect(await refusal(admin.add({ name: 'second', address: 'http://fetcher:3003', publicAddress: 'x' }))).toBe(
        FETCHER_PROBLEM.NameTaken
      )
      expect((await store.read()).servers).toHaveLength(1)
    })

    it('refuses the address of the main server and of the machine itself, written as a name, a number, or a name that resolves to one', async () => {
      resolves['sneaky.example.org'] = ['203.0.113.1', '127.0.0.1']
      resolves['quaerentor-dns.example.org'] = ['10.0.0.5']
      const add = (address: string): Promise<unknown> => admin.add({ name: 'second', address, publicAddress: 'x' })

      expect(await refusal(add('http://api:3001'))).toBe(FETCHER_PROBLEM.AddressMain)
      expect(await refusal(add('http://localhost:3003'))).toBe(FETCHER_PROBLEM.AddressMachine)
      expect(await refusal(add('https://127.0.0.1:3003'))).toBe(FETCHER_PROBLEM.AddressMachine)
      expect(await refusal(add('https://[::1]:3003'))).toBe(FETCHER_PROBLEM.AddressMachine)
      expect(await refusal(add('http://quaerentor-vm:3003'))).toBe(FETCHER_PROBLEM.AddressMachine)
      expect(await refusal(add('https://10.0.0.5:3003'))).toBe(FETCHER_PROBLEM.AddressMachine)
      expect(await refusal(add('https://sneaky.example.org'))).toBe(FETCHER_PROBLEM.AddressMachine)
      expect(await refusal(add('https://quaerentor-dns.example.org'))).toBe(FETCHER_PROBLEM.AddressMachine)
      expect(await refusal(add('http://fetch.example.org:3003'))).toBe(FETCHER_PROBLEM.AddressNeedsTls)
      expect(await refusal(add('https://fetch.example.org/path'))).toBe(FETCHER_PROBLEM.AddressHolds)
      expect(await refusal(add('ftp://fetcher'))).toBe(FETCHER_PROBLEM.AddressNotWeb)
      expect((await store.read()).servers).toEqual([])
    })

    it('refuses a public address that is not a host', async () => {
      for (const publicAddress of ['', ' ', 'a b', 'https://x/y', 'x/y']) {
        expect(await refusal(admin.add({ name: 'second', address: 'http://fetcher:3003', publicAddress }))).toBe(
          FETCHER_PROBLEM.PublicAddressEmpty
        )
      }
      await admin.add({ name: 'second', address: 'http://fetcher:3003', publicAddress: 'main' })
    })
  })

  describe('a new server takes nothing until it is checked and an admin has saved what it reads', () => {
    it('is given no source before a check, passes the check of a runner, and is given one after it', async () => {
      await added()
      const { version } = await admin.view()

      expect(await refusal(admin.saveRules({ readAtVersion: version, rules: { second: only('google-news') } }))).toBe(
        FETCHER_PROBLEM.NotChecked
      )

      const checked = await admin.check('second', false)
      expect(checked).toMatchObject({ outcome: FETCHER_CHECK_OUTCOME.Ok, pinned: false })
      expect(checked.servers.servers[1]).toMatchObject({ checked: true, reads: null, answers: true })

      const saved = await admin.saveRules({
        readAtVersion: checked.servers.version,
        rules: { main: except('google-news'), second: only('google-news') }
      })
      expect(saved.servers.map(({ name, reads }) => [name, reads])).toEqual([
        ['main', except('google-news')],
        ['second', only('google-news')]
      ])
      expect((await store.read()).rules).toEqual({ main: except('google-news'), second: only('google-news') })
    })

    it('says why a check failed, and leaves the server unchecked', async () => {
      const fetcher = await added()
      await database.outsideFetcher.update({
        where: { name: 'second' },
        data: { sealedSecret: cipher.encrypt('another-secret'.padEnd(48, 'z'), fetcherSecretPlace('second')) }
      })

      expect(await admin.check('second', false)).toMatchObject({ outcome: FETCHER_CHECK_OUTCOME.WrongSecret })

      await fetcher.stop()
      expect(await admin.check('second', false)).toMatchObject({ outcome: FETCHER_CHECK_OUTCOME.NoAnswer })
      expect((await store.read()).servers[0]?.checked).toBe(false)
    })

    it('says that no runner took the check when none serves, and nothing was asked of the server', async () => {
      await added()
      const alone = new FetchingServersAdmin({
        store,
        encrypter: cipher,
        checks: new InMemoryFetcherChecks(),
        states,
        load,
        counts,
        clock: { now: () => NOW }
      })

      expect(await alone.check('second', false)).toMatchObject({ outcome: FETCHER_CHECK_OUTCOME.NoRunner })
    })

    it('refuses to check, pause, give a secret to, or take away a server that is not in the list', async () => {
      expect(await refusal(admin.check('ghost', false))).toBe(FETCHER_PROBLEM.NoSuchServer)
      expect(await refusal(admin.pause('ghost', true, true))).toBe(FETCHER_PROBLEM.NoSuchServer)
      expect(await refusal(admin.replaceSecret('ghost'))).toBe(FETCHER_PROBLEM.NoSuchServer)
      expect(await refusal(admin.remove('ghost', true))).toBe(FETCHER_PROBLEM.NoSuchServer)
    })
  })

  describe('what the servers read, saved at once', () => {
    const checkedServers = async (): Promise<number> => {
      await added('second')
      await added('third')
      await admin.check('second', false)
      return (await admin.check('third', false)).servers.version
    }

    it('refuses a save that leaves a source with no server, with its name, and changes neither server', async () => {
      const version = await checkedServers()
      await admin.saveRules({
        readAtVersion: version,
        rules: { main: only('feeds'), second: only('google-news', 'bing-news') }
      })
      const before = await store.read()

      const refused = await admin
        .saveRules({
          readAtVersion: before.version,
          rules: { main: only('feeds'), second: only('google-news', 'bing-news'), third: only('google-news') }
        })
        .then(
          () => undefined,
          (error: unknown) => error
        )
      expect(refused).toBeUndefined()

      const nobody = await admin
        .saveRules({
          readAtVersion: (await store.read()).version,
          rules: { main: only('feeds'), second: only(), third: only() }
        })
        .then(
          () => undefined,
          (error: unknown) => error
        )
      expect(nobody).toBeInstanceOf(SourcesWouldBeUnread)
      expect((nobody as SourcesWouldBeUnread).sources).toEqual(['google-news', 'bing-news'])
      expect((await store.read()).rules).toEqual({
        main: only('feeds'),
        second: only('google-news', 'bing-news'),
        third: only('google-news')
      })
    })

    it('refuses a save over a version that another admin has passed, and that admin`s change stands', async () => {
      const version = await checkedServers()
      await admin.saveRules({ readAtVersion: version, rules: { main: all(), second: only('feeds') } })

      const stale = await admin
        .saveRules({ readAtVersion: version, rules: { main: all(), second: only('google-news') } })
        .then(
          () => undefined,
          (error: unknown) => error
        )

      expect(stale).toBeInstanceOf(FetchingVersionChanged)
      expect((await store.read()).rules.second).toEqual(only('feeds'))
    })

    it('lets one of two admins who save at once through, and refuses the other', async () => {
      const version = await checkedServers()

      const saves = await Promise.allSettled([
        admin.saveRules({ readAtVersion: version, rules: { main: all(), second: only('feeds') } }),
        admin.saveRules({ readAtVersion: version, rules: { main: all(), third: only('feeds') } })
      ])

      expect(saves.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected'])
      const refused = saves.find((save) => save.status === 'rejected') as PromiseRejectedResult
      expect(refused.reason).toBeInstanceOf(FetchingVersionChanged)
      const { rules } = await store.read()
      expect(Object.keys(rules).filter((name) => name !== 'main')).toHaveLength(1)
    })

    it('refuses a rule that names what is not a source, a server that is not in the list, and keeps the list in its order', async () => {
      const version = await checkedServers()
      expect(await refusal(admin.saveRules({ readAtVersion: version, rules: { second: only('not-a-source') } }))).toBe(
        FETCHER_PROBLEM.UnknownSource
      )
      expect(await refusal(admin.saveRules({ readAtVersion: version, rules: { ghost: only('feeds') } }))).toBe(
        FETCHER_PROBLEM.NoSuchServer
      )

      await admin.saveRules({
        readAtVersion: version,
        rules: { main: all(), second: only('feeds', 'google-news', 'feeds') }
      })
      expect((await store.read()).rules.second).toEqual(only('google-news', 'feeds'))
    })
  })

  describe('a pause, a new secret, and taking away', () => {
    it('never pauses or takes away the main server', async () => {
      expect(await refusal(admin.pause('main', true, true))).toBe(FETCHER_PROBLEM.MainFixed)
      expect(await refusal(admin.remove('main', true))).toBe(FETCHER_PROBLEM.MainFixed)
    })

    it('pauses at once when another server reads the sources, and asks first, with the names, when none does', async () => {
      await added()
      const version = (await admin.check('second', false)).servers.version
      await admin.saveRules({ readAtVersion: version, rules: { main: except('feeds'), second: only('feeds') } })

      const asked = await admin.pause('second', true, false).then(
        () => undefined,
        (error: unknown) => error
      )
      expect(asked).toBeInstanceOf(SourcesWouldBeUnread)
      expect((asked as SourcesWouldBeUnread).sources).toEqual(['feeds'])
      expect((await store.read()).servers[0]?.paused).toBe(false)

      const paused = await admin.pause('second', true, true)
      expect(paused.servers[1]).toMatchObject({ paused: true })

      const resumed = await admin.pause('second', false, false)
      expect(resumed.servers[1]).toMatchObject({ paused: false })
    })

    it('never refuses a pause that leaves nothing unread', async () => {
      await added()
      await admin.check('second', false)
      expect((await admin.pause('second', true, false)).servers[1]).toMatchObject({ paused: true })
    })

    it('gives a new secret, shown once, that opens at its place, and the old one no more', async () => {
      const fetcher = await added()
      const before = (await database.outsideFetcher.findUniqueOrThrow({ where: { name: 'second' } })).sealedSecret
      expect(cipher.decrypt(before, fetcherSecretPlace('second'))).toBe(fetcher.secret)

      const renewed = await admin.replaceSecret('second')

      expect(renewed.secret).not.toBe(fetcher.secret)
      expect(renewed.command).toContain(renewed.secret)
      const after = (await database.outsideFetcher.findUniqueOrThrow({ where: { name: 'second' } })).sealedSecret
      expect(cipher.decrypt(after, fetcherSecretPlace('second'))).toBe(renewed.secret)
      expect(JSON.stringify(renewed.servers)).not.toContain(renewed.secret)
      // The server still has the old one until it is changed: the check says so
      expect(await admin.check('second', false)).toMatchObject({ outcome: FETCHER_CHECK_OUTCOME.WrongSecret })
    })

    it('takes a server away with its rule, and refuses when it alone reads a source', async () => {
      await added('second')
      await added('third')
      await admin.check('second', false)
      const version = (await admin.check('third', false)).servers.version
      await admin.saveRules({
        readAtVersion: version,
        rules: { main: except('feeds'), second: only('feeds'), third: only('feeds') }
      })

      const taken = await admin.remove('third', false)
      expect(taken.servers.map(({ name }) => name)).toEqual(['main', 'second'])
      expect((await store.read()).rules.third).toBeUndefined()

      const refused = await admin.remove('second', true).then(
        () => undefined,
        (error: unknown) => error
      )
      expect(refused).toBeInstanceOf(SourcesWouldBeUnread)
      expect((await store.read()).servers.map(({ name }) => name)).toEqual(['second'])
    })

    it('waits for the requests that a server has not finished, or is told to take it away without them', async () => {
      await added()
      load.record('second', 3)

      const busy = await admin.remove('second', false).then(
        () => undefined,
        (error: unknown) => error
      )
      expect(busy).toBeInstanceOf(ServerIsBusy)
      expect((busy as ServerIsBusy).open).toBe(3)
      expect((await admin.view()).servers[1]?.open).toBe(3)

      await admin.remove('second', true)
      expect((await store.read()).servers).toEqual([])
    })
  })

  describe('what the review of 28.10 found', () => {
    it('refuses to take away a server when, with another one paused, a source would be left with none of the servers that work', async () => {
      await added('second')
      await added('third')
      await admin.check('second', false)
      const version = (await admin.check('third', false)).servers.version
      await admin.saveRules({
        readAtVersion: version,
        rules: { main: except('feeds'), second: only('feeds'), third: only('feeds') }
      })
      await admin.pause('third', true, true)

      // `second` alone works and reads the feeds: taking it away leaves them with the paused third server alone
      const refused = await admin.remove('second', true).then(
        () => undefined,
        (error: unknown) => error
      )

      expect(refused).toBeInstanceOf(SourcesWouldBeUnread)
      expect((await store.read()).servers.map(({ name }) => name)).toEqual(['second', 'third'])
    })

    it('answers a change that was made though Redis does not answer, so that it is audited and a secret is not lost', async () => {
      const down = (): Promise<never> => Promise.reject(new Error('Redis is away'))
      const flaky = new FetchingServersAdmin({
        store,
        encrypter: cipher,
        checks,
        states: { record: () => undefined, all: down },
        load: { record: () => undefined, all: down },
        counts: { add: () => undefined, since: down },
        clock: { now: () => NOW },
        machine: () => ({ names: new Set(), addresses: new Set() }),
        resolve: () => Promise.resolve([])
      })

      const result = await flaky.add({ name: 'second', address: 'http://second:3003', publicAddress: 'main' })

      expect(result.secret.length).toBeGreaterThan(30)
      expect(result.servers.servers.map(({ name }) => name)).toEqual(['main', 'second'])
    })

    it('refuses the main server`s own name with a dot at its end, and a name that resolves to what one of its services does', async () => {
      resolves['api'] = ['172.18.0.5']
      resolves['alias.example.org'] = ['172.18.0.5']
      const add = (address: string): Promise<unknown> => admin.add({ name: 'second', address, publicAddress: 'x' })

      expect(await refusal(add('http://runner.:3002'))).toBe(FETCHER_PROBLEM.AddressMain)
      expect(await refusal(add('https://alias.example.org'))).toBe(FETCHER_PROBLEM.AddressMain)
    })

    it('answers a name that two admins add at once as taken, for the one that lost', async () => {
      const one = { name: 'second', address: 'http://second:3003', publicAddress: 'x' }

      const settled = await Promise.allSettled([admin.add(one), admin.add(one)])

      expect(settled.filter(({ status }) => status === 'fulfilled')).toHaveLength(1)
      const lost = settled.find((each) => each.status === 'rejected') as PromiseRejectedResult
      expect(lost.reason).toBeInstanceOf(FetcherRefusal)
    })

    it('marks as checked only the server that the check read: one given a new secret meanwhile stays unchecked', async () => {
      await added()
      const { sealedSecret, address } = (await store.read()).servers[0] as { sealedSecret: string; address: string }
      await admin.replaceSecret('second')

      await expect(store.markChecked('second', undefined, { address, sealedSecret })).rejects.toThrow()

      expect((await store.read()).servers[0]?.checked).toBe(false)
    })
  })

  it('counts what each server did in the last 24 hours and the week, by its name', async () => {
    await added()
    counts.add('@second', OUTSIDE_COUNTER.Requests, 5)
    counts.add('@second', OUTSIDE_COUNTER.Refused, 2)
    counts.add('@second', OUTSIDE_COUNTER.Failed)
    counts.add('@main', OUTSIDE_COUNTER.Requests, 9)

    const { servers } = await admin.view()

    expect(servers.find(({ name }) => name === 'second')).toMatchObject({
      day: { requests: 5, refused: 2, failed: 1 },
      week: { requests: 5, refused: 2, failed: 1 }
    })
    expect(servers.find(({ name }) => name === 'main')?.day.requests).toBe(9)
  })
})

function all(): { kind: 'all' } {
  return { kind: 'all' }
}
