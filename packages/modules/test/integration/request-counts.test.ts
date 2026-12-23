import { PrismaLegalAcceptanceRepository } from '../../src/accounts/infrastructure/prisma-legal-acceptance-repository.js'
import { PrismaAccountLookup } from '../../src/accounts/infrastructure/prisma-account-lookup.js'
import { PrismaRequestCounts } from '../../src/accounts/infrastructure/prisma-request-counts.js'
import { SignUpPruning } from '../../src/accounts/application/sign-up-pruning.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { createTestDatabase } from './support/test-database.js'

const at = (value: string): Date => new Date(`${value}Z`)

describe('the counts of the requests in the store (I-153)', () => {
  let database: Database
  let drop: () => Promise<void>
  let counts: PrismaRequestCounts

  beforeAll(async () => {
    const test = await createTestDatabase('request_counts')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    counts = new PrismaRequestCounts(database)
  })

  beforeEach(async () => {
    await database.requestCount.deleteMany()
    await database.legalAcceptance.deleteMany()
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('reads the count of a key in a window, none when nothing was counted', async () => {
    const window = at('2026-12-22T10:00:00')
    await counts.add('key-a', window)
    await counts.add('key-a', window)

    expect(await counts.count('key-a', window)).toBe(2)
    expect(await counts.count('key-a', at('2026-12-22T11:00:00'))).toBe(0)
    expect(await counts.count('key-c', window)).toBe(0)
  })

  it('finds the account of an email in any case of letters, and none for an email with no account (I-105)', async () => {
    await database.user.create({
      data: {
        id: '00000000-0000-4000-8000-0000000000a1',
        email: 'Ann@Example.com',
        language: 'en',
        timeZone: 'UTC',
        createdAt: at('2026-12-01T10:00:00')
      }
    })
    const accounts = new PrismaAccountLookup(database)

    expect(await accounts.idOfEmail('ann@example.com')).toBe('00000000-0000-4000-8000-0000000000a1')
    expect(await accounts.idOfEmail('nobody@example.com')).toBeNull()
    await database.user.deleteMany()
  })

  it('counts a key by window, and counts requests that come together one by one', async () => {
    const window = at('2026-12-22T10:00:00')

    const together = await Promise.all(Array.from({ length: 8 }, () => counts.add('key-a', window)))

    expect([...together].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
    expect(await counts.add('key-a', at('2026-12-22T11:00:00'))).toBe(1)
    expect(await counts.add('key-b', window)).toBe(1)
    expect(await counts.add('key-a', window)).toBe(9)
  })

  it('deletes the windows that began before a moment, and only them', async () => {
    await counts.add('key-a', at('2026-12-21T09:00:00'))
    await counts.add('key-a', at('2026-12-22T09:00:00'))

    await counts.deleteBefore(at('2026-12-22T00:00:00'))

    expect((await database.requestCount.findMany()).map((row) => row.windowStart)).toEqual([at('2026-12-22T09:00:00')])
  })

  it('is pruned with the acceptances that no user took in 30 days, on the maintenance schedule', async () => {
    const now = at('2026-12-22T10:30:00')
    const row = (
      id: string,
      email: string,
      acceptedAt: Date
    ): Parameters<Database['legalAcceptance']['create']>[0]['data'] => ({
      id,
      email,
      document: 'terms',
      version: '2026-12-01',
      acceptedAt
    })
    await database.legalAcceptance.create({
      data: row('00000000-0000-4000-8000-000000000001', 'old@example.com', at('2026-11-20T10:00:00'))
    })
    await database.legalAcceptance.create({
      data: row('00000000-0000-4000-8000-000000000002', 'new@example.com', at('2026-12-20T10:00:00'))
    })
    await counts.add('old', at('2026-12-21T09:00:00'))
    await counts.add('new', at('2026-12-22T10:00:00'))

    await new SignUpPruning(new PrismaLegalAcceptanceRepository(database), counts, { now: () => now }).run()

    expect((await database.legalAcceptance.findMany()).map((acceptance) => acceptance.email)).toEqual([
      'new@example.com'
    ])
    expect((await database.requestCount.findMany()).map((count) => count.key)).toEqual(['new'])
  })
})
