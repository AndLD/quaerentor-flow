import { randomUUID } from 'node:crypto'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import type { StoredServiceKey } from '../../src/service-keys/application/service-key-repository.js'
import { PrismaServiceKeyRepository } from '../../src/service-keys/infrastructure/prisma-service-key-repository.js'
import { createServiceKeys } from '../../src/service-keys/index.js'
import { FakeCipher } from '../support/fake-cipher.js'
import { keysAre } from '../support/key-check.js'
import { createTestDatabase } from './support/test-database.js'

const at = new Date('2026-12-21T10:00:00Z')

const keyOf = (provider: 'gemini' | 'tavily', minute: number): StoredServiceKey => ({
  id: randomUUID(),
  provider,
  label: `key ${String(minute)}`,
  record: 'fake.current.record',
  hint: '…abcd',
  fingerprint: randomUUID(),
  keyId: 'current',
  cap: 3,
  prices: { inputPerMillionTokens: 100_000, outputPerMillionTokens: 400_000, perRequest: 0 },
  createdAt: new Date(at.getTime() + minute * 60_000)
})

describe("the store of the service's keys", () => {
  let database: Database
  let drop: () => Promise<void>
  let store: PrismaServiceKeyRepository

  beforeAll(async () => {
    const test = await createTestDatabase('service_keys')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    store = new PrismaServiceKeyRepository(database)
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('keeps a key with its prices, and takes it out and puts it back', async () => {
    const gemini = keyOf('gemini', 1)
    const tavily = keyOf('tavily', 2)
    await store.add(tavily)
    await store.add(gemini)

    expect(await store.list()).toEqual([gemini, tavily])
    expect(await store.list('tavily')).toEqual([tavily])
    await store.takeOut(gemini.id, 'spent', '2026-12-21')
    expect((await store.list('gemini'))[0]?.out).toEqual({ reason: 'spent', period: '2026-12-21' })
    expect(await store.putBack(gemini.id)).toBe(true)
    expect((await store.list('gemini'))[0]?.out).toBeUndefined()
    expect(await store.putBack(randomUUID())).toBe(false)
    expect(await store.putBack('not-an-id')).toBe(false)
    expect(await store.remove('not-an-id')).toBe(false)
  })

  it('never counts past the cap of a period, however many ask at once', async () => {
    const key = keyOf('gemini', 3)
    await store.add(key)

    const counted = await Promise.all(
      Array.from({ length: 10 }, () => store.reserve(key.id, '2026-12-21', key.cap, '2026-12-21'))
    )

    expect(counted.filter(Boolean)).toHaveLength(3)
    expect((await store.usageOf(key.id, '2026-12-21')).requests).toBe(3)
    expect(await store.reserve(key.id, '2026-12-22', key.cap, '2026-12-22')).toBe(true)
    expect(await store.reserve(key.id, '2026-12-23', 0, '2026-12-23')).toBe(false)
  })

  it('adds what the answers used to the period, and forgets it with the key', async () => {
    const key = keyOf('gemini', 4)
    await store.add(key)
    await store.reserve(key.id, '2026-12-21', key.cap, '2026-12-21')

    await store.spent(key.id, '2026-12-21', { inputTokens: 10, outputTokens: 2, costMicros: 3 }, '2026-12-21')
    await store.spent(key.id, '2026-12-21', { inputTokens: 5, outputTokens: 1, costMicros: 4 }, '2026-12-21')
    expect(await store.daysOf(key.id, '2026-12-21')).toEqual([{ day: '2026-12-21', requests: 1 }])
    expect(await store.daysOf(key.id, '2026-12-22')).toEqual([])

    expect(await store.usageOf(key.id, '2026-12-21')).toEqual({
      requests: 1,
      inputTokens: 15,
      outputTokens: 3,
      costMicros: 7
    })
    expect(await store.remove(key.id)).toBe(true)
    expect(await store.usageOf(key.id, '2026-12-21')).toMatchObject({ requests: 0 })
  })

  it('moves a record to the current key pair', async () => {
    const [first] = await store.list('tavily')

    await store.replaceRecord(first?.id ?? '', 'fake.next.record', 'next', first?.record ?? '')

    expect((await store.ofOtherKeyPairs('current', 10)).map(({ record }) => record)).toEqual(['fake.next.record'])
  })

  it('moves a record only while it is the one that was read', async () => {
    const [moved] = await store.ofOtherKeyPairs('current', 10)

    await store.replaceRecord(moved?.id ?? '', 'fake.other.record', 'other', 'a record that was read earlier')

    expect((await store.ofOtherKeyPairs('other', 10)).map(({ record }) => record)).toEqual(['fake.next.record'])
  })

  it("serves the server's command line: a key added there is listed by its hint", async () => {
    const keys = createServiceKeys(database, new FakeCipher(), keysAre(), { now: () => at })
    const added = await keys.add({ provider: 'gemini', label: 'from the server', key: 'AIza-server-key' })

    expect(added.ok).toBe(true)
    expect((await keys.list()).find(({ label }) => label === 'from the server')).toMatchObject({
      hint: '…-key',
      cap: 400
    })
  })
})
