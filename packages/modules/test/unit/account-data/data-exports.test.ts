import { DATA_EXPORT_FORMAT, type DataExport } from '@quaerentor/contracts'
import { DataExports } from '../../../src/account-data/application/data-exports.js'

const at = new Date('2026-12-15T23:59:59Z')

const empty: DataExport = {
  format: DATA_EXPORT_FORMAT,
  exportedAt: at.toISOString(),
  profile: {
    id: '00000000-0000-4000-8000-000000000001',
    email: 'ann@example.com',
    name: null,
    hasAvatar: false,
    language: 'uk',
    timeZone: 'Europe/Kyiv',
    onboardingDone: false,
    tourDone: false,
    plan: 'free',
    access: 'active',
    createdAt: at.toISOString(),
    limitOverrides: null
  },
  apiKeys: [{ provider: 'tavily', hint: '…abcd', createdAt: at.toISOString(), updatedAt: at.toISOString() }],
  bots: [],
  library: [],
  notifications: []
}

describe("the export of a user's data", () => {
  it("is named by the day it was made in UTC, and holds the reader's data as indented JSON", async () => {
    const file = await new DataExports({ read: () => Promise.resolve(empty) }, { now: () => at }).make('ann')

    expect(file.name).toBe('quaerentor-data-2026-12-15.json')
    expect(JSON.parse(file.text)).toEqual(empty)
    expect(file.text).toContain('\n  "profile"')
  })

  it('keeps only what the contract names: a column the reader should not have read never reaches the file', async () => {
    const leaky = {
      ...empty,
      apiKeys: [{ ...empty.apiKeys[0], record: 'the sealed record', keyId: 'k1' }],
      refreshToken: 'a token'
    } as unknown as DataExport

    const { text } = await new DataExports({ read: () => Promise.resolve(leaky) }, { now: () => at }).make('ann')

    expect(text).not.toContain('record')
    expect(text).not.toContain('sealed')
    expect(text).not.toContain('refreshToken')
    expect(text).not.toContain('keyId')
  })

  it('refuses to make a file that is not in the contract', async () => {
    const wrong = { ...empty, format: 1 } as unknown as DataExport

    await expect(
      new DataExports({ read: () => Promise.resolve(wrong) }, { now: () => at }).make('ann')
    ).rejects.toThrow()
  })
})
