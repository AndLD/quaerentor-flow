import { PRESET_REFUSAL, type StoredPreset } from '../../src/admin-users/application/limit-presets.js'
import { PrismaLimitPresetStore } from '../../src/admin-users/infrastructure/prisma-limit-preset-store.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { createTestDatabase } from './support/test-database.js'

const at = new Date('2026-12-22T10:00:00Z')
const NONE = {
  bots: null,
  topicsPerBot: null,
  runsPer24Hours: null,
  fixedItemsPerBot: null,
  retentionDays: null,
  dataRequestTestsPerDay: null,
  sentenceLength: null,
  guestsPerBot: null
}
const preset = (n: number, name: string, limits: Partial<StoredPreset['limits']> = { bots: 3 }): StoredPreset => ({
  id: `00000000-0000-4000-8000-00000000010${String(n)}`,
  name,
  limits: { ...NONE, ...limits },
  updatedAt: at
})

describe('the store of the presets of limits', () => {
  let database: Database
  let drop: () => Promise<void>
  let store: PrismaLimitPresetStore

  beforeAll(async () => {
    const test = await createTestDatabase('limit_presets')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    store = new PrismaLimitPresetStore(database)
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('keeps a preset with its numbers and its unlimited ones, lists them by name, and finds one by its id', async () => {
    expect(await store.create(preset(2, 'Beta', { bots: 5, retentionDays: 'unlimited' }))).toBe(true)
    expect(await store.create(preset(1, 'Alpha', { runsPer24Hours: 'unlimited' }))).toBe(true)

    expect((await store.list()).map(({ name }) => name)).toEqual(['Alpha', 'Beta'])
    expect(await store.find(preset(2, '').id)).toEqual(preset(2, 'Beta', { bots: 5, retentionDays: 'unlimited' }))
    expect(await store.find(preset(9, '').id)).toBeNull()
  })

  it('refuses a name another preset has, on a new preset and on a change, and a change of one that is not there', async () => {
    expect(await store.create(preset(3, 'Alpha'))).toBe(false)
    expect(await store.update(preset(2, 'Alpha'))).toBe(PRESET_REFUSAL.NameTaken)
    expect(await store.update(preset(9, 'Gone'))).toBe(PRESET_REFUSAL.NotFound)
    expect(await store.update(preset(2, 'Beta', { bots: 8 }))).toBeNull()
    expect((await store.find(preset(2, '').id))?.limits.bots).toBe(8)
    expect((await store.find(preset(2, '').id))?.limits.retentionDays).toBeNull()
  })

  it('fails as it is where the store fails for another reason than a name taken or a preset that is not there', async () => {
    const broken = new Error('the store is away')
    const failing = new PrismaLimitPresetStore({
      limitPreset: { create: () => Promise.reject(broken), update: () => Promise.reject(broken) }
    } as unknown as Database)

    await expect(failing.create(preset(5, 'Gamma'))).rejects.toBe(broken)
    await expect(failing.update(preset(5, 'Gamma'))).rejects.toBe(broken)
  })

  it('keeps the sentence length of a preset, and reads a preset that was saved before it existed as naming none', async () => {
    expect(await store.create(preset(6, 'Long', { sentenceLength: 4000 }))).toBe(true)
    expect((await store.find(preset(6, '').id))?.limits.sentenceLength).toBe(4000)

    await database.limitPreset.create({
      data: {
        id: preset(7, '').id,
        name: 'Before',
        limits: {
          bots: 5,
          topicsPerBot: null,
          runsPer24Hours: null,
          fixedItemsPerBot: null,
          retentionDays: null,
          dataRequestTestsPerDay: 7
        },
        updatedAt: at
      }
    })
    expect((await store.find(preset(7, '').id))?.limits).toEqual({ ...NONE, bots: 5, dataRequestTestsPerDay: 7 })
    // One that holds a value that no sentence length can be is read as naming none
    await database.limitPreset.update({
      where: { id: preset(7, '').id },
      data: { limits: { ...NONE, bots: 5, sentenceLength: 'unlimited' } }
    })
    expect((await store.find(preset(7, '').id))?.limits.sentenceLength).toBeNull()
    await store.delete(preset(6, '').id)
    await store.delete(preset(7, '').id)
  })

  it('deletes a preset once, and no user holds a reference to it', async () => {
    expect(await store.delete(preset(1, '').id)).toBe(true)
    expect(await store.delete(preset(1, '').id)).toBe(false)
    expect((await store.list()).map(({ name }) => name)).toEqual(['Beta'])
  })
})
