import { readFileSync } from 'node:fs'
import { adminBotConfigurationSchema, adminBotDetailSchema, botConfigurationSchema } from '../../src/index.js'

const owner: unknown = JSON.parse(
  readFileSync(new URL('../fixtures/owner-configuration.json', import.meta.url), 'utf8')
)

// The admin's page of a bot (I-216): the schema names the fields that the page shows, and takes no other.

const shown = {
  topics: [{ name: 'Energy', itemLimit: 4 }, { name: 'Economy' }],
  tags: ['news'],
  channels: ['@energy_channel'],
  itemLimit: 30,
  schedule: { times: ['09:00', '18:00'] },
  timeZone: 'Europe/Kyiv',
  reviewBeforePublishing: true,
  reviewRules: { waitHours: 24, noExpiry: false, atEnd: 'drop', freeItems: false },
  fixedItems: 2
}

describe("the admin's page of a bot", () => {
  it('takes the fields that the page shows', () => {
    expect(adminBotConfigurationSchema.safeParse(shown).success).toBe(true)
  })

  it('takes no other field, so that the whole configuration, or a field that joins it later, does not pass (I-216)', () => {
    const whole = botConfigurationSchema.parse(owner)
    expect(adminBotConfigurationSchema.safeParse(whole).success).toBe(false)
    for (const field of [
      'sources',
      'description',
      'include',
      'languageNotes',
      'destinations',
      'keptTemplates',
      'future'
    ]) {
      expect([field, adminBotConfigurationSchema.safeParse({ ...shown, [field]: [] }).success]).toEqual([field, false])
    }
    expect(
      adminBotConfigurationSchema.safeParse({ ...shown, topics: [{ name: 'Energy', note: 'a note' }] }).success
    ).toBe(false)
    expect(
      adminBotConfigurationSchema.safeParse({ ...shown, topics: [{ name: 'Energy', fixedItems: [] }] }).success
    ).toBe(false)
  })

  it('takes no field beside the bot and its configuration', () => {
    const bot = {
      id: '00000000-0000-4000-8000-000000000001',
      name: 'News',
      state: 'active',
      version: 1,
      runnerGroup: 'default',
      owner: { id: '00000000-0000-4000-8000-000000000002', email: null },
      createdAt: '2026-12-17T10:00:00.000Z',
      updatedAt: '2026-12-17T10:00:00.000Z'
    }
    expect(adminBotDetailSchema.safeParse({ bot, configuration: shown }).success).toBe(true)
    expect(adminBotDetailSchema.safeParse({ bot, configuration: shown, sources: {} }).success).toBe(false)
  })
})
