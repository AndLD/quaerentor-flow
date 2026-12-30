import { createDatabase, type Database, migrateDatabase } from '../../../../src/database/index.js'
import {
  FetchingChanged,
  FetchingRefused,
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
})
