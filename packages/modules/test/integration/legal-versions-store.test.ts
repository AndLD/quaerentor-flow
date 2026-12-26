import { PrismaLegalVersionStore } from '../../src/accounts/infrastructure/prisma-legal-version-store.js'
import { PrismaLegalAdminStore } from '../../src/admin-legal/infrastructure/prisma-legal-admin-store.js'
import { acceptanceKey } from '../../src/admin-legal/application/legal-admin.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { SUMMARY, textsOf } from '../support/memory-legal-versions.js'
import { createTestDatabase } from './support/test-database.js'

const day = (date: string): Date => new Date(`${date}T10:00:00Z`)
const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

describe('the legal versions and their counts in the store', () => {
  let database: Database
  let drop: () => Promise<void>

  beforeAll(async () => {
    const test = await createTestDatabase('legal_versions')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
  })

  beforeEach(async () => {
    await database.legalVersion.deleteMany()
    await database.legalAcceptance.deleteMany()
    await database.user.deleteMany()
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('keeps a version with its texts and its summary, and reads the list without the texts', async () => {
    const store = new PrismaLegalVersionStore(database)
    const admin = await database.user.create({
      data: { id: id(9), language: 'en', timeZone: 'Europe/Kyiv', createdAt: day('2026-12-01') }
    })
    await store.add({
      id: id(1),
      document: 'terms',
      version: '2027-01-05',
      texts: textsOf('T2'),
      summary: SUMMARY,
      effectiveAt: day('2027-01-05'),
      publishedAt: day('2026-12-24'),
      publishedBy: admin.id
    })

    expect(await store.list()).toEqual([
      {
        document: 'terms',
        version: '2027-01-05',
        effectiveAt: day('2027-01-05'),
        publishedAt: day('2026-12-24'),
        summary: SUMMARY
      }
    ])
    expect(await store.textsOf('terms', '2027-01-05')).toEqual(textsOf('T2'))
    expect(await store.textsOf('terms', '1999-01-01')).toBeNull()
  })

  it('keeps the summary in every language that an admin wrote, and reads a version from before as Ukrainian and English alone (26.5)', async () => {
    const store = new PrismaLegalVersionStore(database)
    const summary = { ...SUMMARY, ru: 'Добавлен раздел', fr: 'Une section a été ajoutée', pl: 'Dodano rozdział' }
    const admin = await database.user.create({
      data: { id: id(9), language: 'en', timeZone: 'Europe/Kyiv', createdAt: day('2026-12-01') }
    })
    await store.add({
      id: id(6),
      document: 'terms',
      version: '2027-01-05',
      texts: { ...textsOf('T2'), fr: textsOf('T2').en },
      summary,
      effectiveAt: day('2027-01-05'),
      publishedAt: day('2026-12-24'),
      publishedBy: admin.id
    })
    await store.add({
      id: id(7),
      document: 'terms',
      version: '2027-01-06',
      texts: textsOf('T3'),
      summary: SUMMARY,
      effectiveAt: day('2027-01-06'),
      publishedAt: day('2026-12-24'),
      publishedBy: admin.id
    })
    // A row as it was before the column: none of the other languages
    await database.legalVersion.create({
      data: {
        id: id(8),
        document: 'privacy',
        version: '2027-01-07',
        texts: textsOf('P'),
        summaryUk: 'Старе',
        summaryEn: 'Old',
        effectiveAt: day('2027-01-07'),
        publishedAt: day('2026-12-24')
      }
    })

    const rows = await store.list()
    const summaryOf = (version: string): unknown => rows.find((row) => row.version === version)?.summary
    expect(summaryOf('2027-01-05')).toEqual(summary)
    expect(summaryOf('2027-01-06')).toEqual(SUMMARY)
    expect(summaryOf('2027-01-07')).toEqual({ uk: 'Старе', en: 'Old' })
    expect(
      (
        await database.legalVersion.findUnique({
          where: { document_version: { document: 'terms', version: '2027-01-06' } }
        })
      )?.summaryOthers
    ).toBeNull()
    // A language with an unusable value is left out alone
    await database.legalVersion.update({
      where: { document_version: { document: 'terms', version: '2027-01-06' } },
      data: { summaryOthers: { ru: 'Изменено', fr: '', de: 5 } }
    })
    expect((await store.list()).find((row) => row.version === '2027-01-06')?.summary).toEqual({
      ...SUMMARY,
      ru: 'Изменено'
    })
    expect(await store.textsOf('terms', '2027-01-05')).toEqual({ ...textsOf('T2'), fr: textsOf('T2').en })
  })

  it('leaves out a row of a page it does not know, and reads texts that do not parse as none', async () => {
    await database.legalVersion.createMany({
      data: [
        {
          id: id(2),
          document: 'imprint',
          version: '2027-01-05',
          texts: textsOf('X'),
          summaryUk: 'x',
          summaryEn: 'x',
          effectiveAt: day('2027-01-05'),
          publishedAt: day('2026-12-24')
        },
        {
          id: id(3),
          document: 'privacy',
          version: '2027-01-06',
          texts: { broken: true },
          summaryUk: 'x',
          summaryEn: 'x',
          effectiveAt: day('2027-01-06'),
          publishedAt: day('2026-12-24')
        }
      ]
    })
    const store = new PrismaLegalVersionStore(database)

    expect((await store.list()).map((row) => row.document)).toEqual(['privacy'])
    expect(await store.textsOf('privacy', '2027-01-06')).toBeNull()
  })

  it('deletes a version that has not taken effect and no other', async () => {
    const store = new PrismaLegalVersionStore(database)
    const stored = (n: number, version: string, effectiveAt: Date): object => ({
      id: id(n),
      document: 'cookies',
      version,
      texts: textsOf('C'),
      summaryUk: 'x',
      summaryEn: 'x',
      effectiveAt,
      publishedAt: day('2026-12-24')
    })
    await database.legalVersion.createMany({
      data: [stored(4, '2027-01-05', day('2027-01-05')), stored(5, '2026-12-25', day('2026-12-25'))] as never
    })
    const now = day('2026-12-30')

    expect(await store.removeScheduled('cookies', '2026-12-25', now)).toBe(false)
    expect(await store.removeScheduled('cookies', '2027-01-05', now)).toBe(true)
    expect(await store.removeScheduled('cookies', '2027-01-05', now)).toBe(false)
    expect((await store.list()).map((entry) => entry.version)).toEqual(['2026-12-25'])
  })

  it('counts the users who accepted each version once, and the active users', async () => {
    await database.user.createMany({
      data: [
        { id: id(10), language: 'en', timeZone: 'Europe/Kyiv', createdAt: day('2026-12-01'), access: 'active' },
        { id: id(11), language: 'en', timeZone: 'Europe/Kyiv', createdAt: day('2026-12-01'), access: 'active' },
        { id: id(12), language: 'en', timeZone: 'Europe/Kyiv', createdAt: day('2026-12-01'), access: 'waiting' }
      ]
    })
    const accepted = (n: number, userId: string | null, document: string, version: string): object => ({
      id: id(n),
      email: 'a@example.com',
      userId,
      document,
      version,
      acceptedAt: day('2026-12-24')
    })
    await database.legalAcceptance.createMany({
      data: [
        accepted(20, id(10), 'terms', '2026-12-22'),
        accepted(21, id(10), 'terms', '2026-12-22'),
        accepted(22, id(11), 'terms', '2026-12-22'),
        accepted(23, id(11), 'privacy', '2026-12-23'),
        accepted(24, null, 'terms', '2026-12-22')
      ] as never
    })
    const store = new PrismaLegalAdminStore(database)

    const counts = await store.acceptedCounts()
    expect(counts.get(acceptanceKey('terms', '2026-12-22'))).toBe(2)
    expect(counts.get(acceptanceKey('privacy', '2026-12-23'))).toBe(1)
    expect(counts.size).toBe(2)
    expect(await store.activeUsers()).toBe(2)
  })
})
