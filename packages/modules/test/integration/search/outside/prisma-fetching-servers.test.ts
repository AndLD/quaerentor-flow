import { createDatabase, type Database, migrateDatabase } from '../../../../src/database/index.js'
import {
  FetchingChanged,
  FetchingRefused,
  FetchingUnchecked,
  FetchingUnread,
  leaveNoSourceUnread,
  PrismaFetchingServers
} from '../../../../src/search/infrastructure/outside/prisma-fetching-servers.js'
import { createTestDatabase } from '../../support/test-database.js'

const server = (name: string): { name: string; address: string; publicAddress: string; sealedSecret: string } => ({
  name,
  address: `http://${name}:3003`,
  publicAddress: 'main',
  sealedSecret: `sealed-${name}`
})

describe('the fetching servers in the store', () => {
  let database: Database
  let drop: () => Promise<void>
  let store: PrismaFetchingServers

  beforeAll(async () => {
    const test = await createTestDatabase('fetching_servers')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    store = new PrismaFetchingServers(database)
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  afterEach(async () => {
    await database.outsideFetcher.deleteMany()
    await database.outsideFetchingRules.deleteMany()
  })

  it('is empty at first, as it is on production: no server, no rule and version 0', async () => {
    expect(await store.read()).toEqual({ version: 0, servers: [], rules: {} })
  })

  it('adds a server that reads nothing yet, and raises the version at each change', async () => {
    expect(await store.add(server('second'), true)).toBe(1)
    expect(await store.add(server('third'), true)).toBe(2)

    const snapshot = await store.read()
    expect(snapshot.version).toBe(2)
    expect(snapshot.servers.map(({ name, paused }) => [name, paused])).toEqual([
      ['second', false],
      ['third', false]
    ])
    expect(snapshot.rules).toEqual({})
  })

  it('replaces the rules of every server at once, the main one too, and keeps them as they were written', async () => {
    await store.add(server('second'), true)
    await store.replaceRules({
      main: { kind: 'except', sources: ['telegram'] },
      second: { kind: 'only', sources: ['telegram'] }
    })

    expect((await store.read()).rules).toEqual({
      main: { kind: 'except', sources: ['telegram'] },
      second: { kind: 'only', sources: ['telegram'] }
    })
  })

  it('refuses a save that was made on a version that another save has passed, and changes nothing', async () => {
    await store.add(server('second'), true)
    const { version } = await store.read()
    await store.replaceRules({ second: { kind: 'all' } }, version)

    await expect(store.replaceRules({ second: { kind: 'only', sources: ['feeds'] } }, version)).rejects.toThrow(
      FetchingChanged
    )
    expect((await store.read()).rules).toEqual({ second: { kind: 'all' } })
  })

  it('lets only one of two saves at once, made on one version, through', async () => {
    await store.add(server('second'), true)
    const { version } = await store.read()

    const saves = await Promise.allSettled([
      store.replaceRules({ second: { kind: 'all' } }, version),
      store.replaceRules({ second: { kind: 'only', sources: ['feeds'] } }, version)
    ])

    expect(saves.filter(({ status }) => status === 'fulfilled')).toHaveLength(1)
    expect(saves.filter(({ status }) => status === 'rejected')).toHaveLength(1)
  })

  it('refuses a rule for a server that is not in the list, a name that cannot name one, and an address that is not safe', async () => {
    await expect(store.replaceRules({ ghost: { kind: 'all' } })).rejects.toThrow(FetchingRefused)
    await expect(store.add(server('main'), true)).rejects.toThrow(FetchingRefused)
    await expect(store.add({ ...server('second'), address: 'http://fetch.example.org:3003' }, true)).rejects.toThrow(
      /TLS/
    )
    await expect(store.add({ ...server('second'), publicAddress: ' ' }, true)).rejects.toThrow(FetchingRefused)
    expect(await store.read()).toEqual({ version: 0, servers: [], rules: {} })
  })

  it('keeps the table itself from a name `main`, whatever writes it', async () => {
    await expect(
      database.outsideFetcher.create({ data: { ...server('main'), createdAt: new Date() } })
    ).rejects.toThrow()
  })

  it('pauses and resumes a server, gives it a new secret, and takes it away with its rule', async () => {
    await store.add(server('second'), true)
    await store.replaceRules({ second: { kind: 'all' }, main: { kind: 'all' } })

    await store.pause('second', true)
    expect((await store.read()).servers[0]?.paused).toBe(true)
    await store.pause('second', false)
    await store.replaceSecret('second', 'sealed-again')
    expect((await store.read()).servers[0]).toMatchObject({ paused: false, sealedSecret: 'sealed-again' })

    await store.remove('second')
    expect(await store.read()).toMatchObject({ servers: [], rules: { main: { kind: 'all' } } })
    await expect(store.pause('second', true)).rejects.toThrow(FetchingRefused)
    await expect(store.replaceSecret('second', 'x')).rejects.toThrow(FetchingRefused)
    await expect(store.remove('second')).rejects.toThrow(FetchingRefused)
  })

  it('leaves a server with no rule when what is stored for it cannot be read, so that it reads nothing', async () => {
    await store.add(server('second'), true)
    await database.outsideFetchingRules.update({
      where: { id: 1 },
      data: { rules: { second: { kind: 'sometimes' }, third: 'all', main: { kind: 'only', sources: [1] } } }
    })

    expect((await store.read()).rules).toEqual({})
  })

  describe('what 28.10 adds: a check before any source, and no source left with no server', () => {
    it('adds a server unchecked, gives it no source until it passes a check, and pins the certificate it proved', async () => {
      await store.add(server('second'), false)
      expect((await store.read()).servers[0]).toMatchObject({ checked: false, certificateFingerprint: null })

      await expect(store.replaceRules({ second: { kind: 'all' } })).rejects.toThrow(FetchingUnchecked)
      await expect(store.replaceRules({ second: { kind: 'except', sources: ['feeds'] } })).rejects.toThrow(
        FetchingUnchecked
      )
      // A rule that reads nothing is no source
      await store.replaceRules({ second: { kind: 'only', sources: [] } })

      const fingerprint = Array.from({ length: 32 }, (_, index) =>
        index.toString(16).padStart(2, '0').toUpperCase()
      ).join(':')
      await store.markChecked('second', fingerprint)
      expect((await store.read()).servers[0]).toMatchObject({ checked: true, certificateFingerprint: fingerprint })
      await store.replaceRules({ second: { kind: 'all' } })
      // A later check that pins nothing leaves the pin as it was
      await store.markChecked('second')
      expect((await store.read()).servers[0]?.certificateFingerprint).toBe(fingerprint)
      await expect(store.markChecked('ghost')).rejects.toThrow(FetchingRefused)
    })

    it('keeps the table to a certificate fingerprint of the form that Node writes, whatever writes it', async () => {
      await store.add(server('second'), true)
      await expect(
        database.outsideFetcher.update({ where: { name: 'second' }, data: { certificateFingerprint: 'abc' } })
      ).rejects.toThrow()
    })

    it('refuses a name that is taken, and changes nothing', async () => {
      await store.add(server('second'), true)
      await expect(store.add(server('second'), true)).rejects.toThrow(/already/)
      expect((await store.read()).version).toBe(1)
    })

    it('refuses a save that leaves a source with no server, with its name, and changes none of the servers', async () => {
      await store.add(server('second'), true)
      await store.add(server('third'), true)
      await store.replaceRules({ main: { kind: 'all' }, second: { kind: 'only', sources: ['feeds'] } })
      const before = await store.read()

      // Two servers change at once, and the main server leaves Google News, Bing News and the feeds to servers that read neither
      const refused = store.replaceRules(
        {
          main: { kind: 'only', sources: [] },
          second: { kind: 'only', sources: ['feeds'] },
          third: { kind: 'only', sources: [] }
        },
        before.version,
        leaveNoSourceUnread
      )
      await expect(refused).rejects.toThrow(FetchingUnread)
      await expect(refused).rejects.toMatchObject({ sources: ['google-news', 'bing-news'] })

      expect(await store.read()).toEqual(before)
    })

    it('saves two servers at once, the one for Google News and the other for what is left, with no moment between them', async () => {
      await store.add(server('second'), true)
      await store.replaceRules({ main: { kind: 'all' } })
      const stop = { now: false }
      const seen: string[] = []
      // A reader that reads as fast as it can, all the while the saves alternate: every record it takes is one of the two, whole
      const reader = (async (): Promise<void> => {
        while (!stop.now) {
          const { rules } = await store.read()
          seen.push(JSON.stringify(rules))
        }
      })()
      const one = {
        main: { kind: 'except' as const, sources: ['google-news'] },
        second: { kind: 'only' as const, sources: ['google-news'] }
      }
      const other = { main: { kind: 'all' as const }, second: { kind: 'only' as const, sources: [] } }
      for (let round = 0; round < 12; round += 1) {
        // The two parts of each are safe only together: `one` alone for main would leave Google News to nobody
        await store.replaceRules(round % 2 === 0 ? one : other, undefined, leaveNoSourceUnread)
      }
      stop.now = true
      await reader

      // Each record that was read is one of the three that were written, whole: none holds the main server's part of one and the second's of another
      const written = [JSON.stringify({ main: { kind: 'all' } }), JSON.stringify(one), JSON.stringify(other)]
      expect(seen.length).toBeGreaterThan(0)
      expect(seen.filter((rules) => !written.includes(rules))).toEqual([])
    })

    it('lets a pause through whatever it leaves, and asks the guard of the caller', async () => {
      await store.add(server('second'), true)
      await store.replaceRules({
        main: { kind: 'except', sources: ['feeds'] },
        second: { kind: 'only', sources: ['feeds'] }
      })

      await expect(store.pause('second', true, leaveNoSourceUnread)).rejects.toThrow(FetchingUnread)
      expect((await store.read()).servers[0]?.paused).toBe(false)
      await store.pause('second', true)
      expect((await store.read()).servers[0]?.paused).toBe(true)
    })

    it('refuses to take away a server that alone reads a source, and takes away one that does not', async () => {
      await store.add(server('second'), true)
      await store.add(server('third'), true)
      await store.replaceRules({
        main: { kind: 'except', sources: ['feeds'] },
        second: { kind: 'only', sources: ['feeds'] },
        third: { kind: 'only', sources: ['feeds'] }
      })

      await store.remove('third', leaveNoSourceUnread)
      await expect(store.remove('second', leaveNoSourceUnread)).rejects.toThrow(FetchingUnread)
      expect((await store.read()).servers.map(({ name }) => name)).toEqual(['second'])
    })
  })
})
