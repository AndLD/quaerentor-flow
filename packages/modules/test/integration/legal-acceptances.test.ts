import { LEGAL_DOCUMENT, LEGAL_VERSIONS } from '@quaerentor/contracts'
import { LegalPages } from '../../src/accounts/application/legal-pages.js'
import { LegalVersionBook } from '../../src/accounts/application/legal-versions.js'
import { PrismaLegalVersionStore } from '../../src/accounts/infrastructure/prisma-legal-version-store.js'
import { PrismaLegalAcceptanceRepository } from '../../src/accounts/infrastructure/prisma-legal-acceptance-repository.js'
import { PrismaUserRepository } from '../../src/accounts/infrastructure/prisma-user-repository.js'
import { SUMMARY, textsOf } from '../support/memory-legal-versions.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { createTestDatabase } from './support/test-database.js'

const OWNER = { name: 'Test Owner', address: '1 Test Street', email: 'owner@example.test' }
const day = (date: string): Date => new Date(`${date}T10:00:00Z`)
const person = (
  name: string
): { subject: string; email: string; language: null; emailConfirmed: true; googleOnly: false } => ({
  subject: name,
  email: `${name}@Example.com`,
  language: null,
  emailConfirmed: true,
  googleOnly: false
})

describe('the acceptance of the legal pages in the store', () => {
  let database: Database
  let drop: () => Promise<void>
  let now = day('2027-01-02')
  const legal = (): LegalPages =>
    new LegalPages(
      OWNER,
      new PrismaLegalAcceptanceRepository(database),
      new LegalVersionBook(new PrismaLegalVersionStore(database), { now: () => now }),
      { now: () => now },
      null
    )

  beforeAll(async () => {
    const test = await createTestDatabase('legal_acceptances')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
  })

  beforeEach(async () => {
    await database.legalAcceptance.deleteMany()
    await database.user.deleteMany()
    now = day('2027-01-02')
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('gives the acceptance of a sign-up to the user whose first sign-in follows, whatever the case of the email', async () => {
    await legal().recordSignUp('ANN@example.com')
    const users = new PrismaUserRepository(database)

    const ann = await users.ensure(person('ann'), now)

    expect(ann).not.toBeNull()
    const rows = await database.legalAcceptance.findMany({ where: { userId: ann?.id } })
    expect(rows.map((row) => row.document).sort()).toEqual([LEGAL_DOCUMENT.Privacy, LEGAL_DOCUMENT.Terms])
    expect(rows.every((row) => row.version === LEGAL_VERSIONS[row.document as 'terms' | 'privacy'])).toBe(true)
    expect(await legal().acceptanceOf({ id: ann?.id ?? '', email: ann?.email ?? null })).toMatchObject({
      accepted: true
    })
  })

  it('gives nothing to a person whose first sign-in is with Google, or whose email is not confirmed, so that no one accepts for another', async () => {
    await legal().recordSignUp('eve@example.com')
    const google = await new PrismaUserRepository(database).ensure({ ...person('eve'), googleOnly: true }, now)

    expect(await database.legalAcceptance.count({ where: { userId: google?.id } })).toBe(0)
    expect(await database.legalAcceptance.count({ where: { userId: null } })).toBe(2)
    expect((await legal().acceptanceOf({ id: google?.id ?? '', email: null })).accepted).toBe(false)

    await legal().recordSignUp('fay@example.com')
    const unconfirmed = await new PrismaUserRepository(database).ensure(
      { ...person('fay'), emailConfirmed: false },
      now
    )
    expect(await database.legalAcceptance.count({ where: { userId: unconfirmed?.id } })).toBe(0)
  })

  it('takes nothing for a user who signed up with Google: they are asked, and accepting keeps the versions', async () => {
    const bob = await new PrismaUserRepository(database).ensure(person('bob'), now)
    const bobId = { id: bob?.id ?? '', email: bob?.email ?? null }
    expect((await legal().acceptanceOf(bobId)).accepted).toBe(false)

    await legal().accept(bobId)

    expect((await legal().acceptanceOf(bobId)).accepted).toBe(true)
    expect(await database.legalAcceptance.count({ where: { userId: bob?.id } })).toBe(2)
  })

  it('asks again when a version changes, and keeps the older acceptance as it was', async () => {
    const cy = await new PrismaUserRepository(database).ensure(person('cy'), now)
    await database.legalAcceptance.createMany({
      data: ['terms', 'privacy'].map((document, index) => ({
        id: `00000000-0000-4000-8000-00000000000${String(index)}`,
        email: 'cy@example.com',
        userId: cy?.id ?? null,
        document,
        version: '2020-01-01',
        acceptedAt: day('2020-01-01')
      }))
    })

    expect((await legal().acceptanceOf({ id: cy?.id ?? '', email: null })).accepted).toBe(false)
    expect(await database.legalAcceptance.count({ where: { userId: cy?.id } })).toBe(2)
  })

  it('asks again when a published version takes effect, at the time it names, and keeps every version and its texts', async () => {
    const book = new LegalVersionBook(new PrismaLegalVersionStore(database), { now: () => now })
    const dan = await new PrismaUserRepository(database).ensure(person('dan'), now)
    const danId = { id: dan?.id ?? '', email: dan?.email ?? null }
    await legal().accept(danId)
    expect((await legal().acceptanceOf(danId)).accepted).toBe(true)

    const published = await book.publish('terms', danId.id, textsOf('Terms 2'), SUMMARY, day('2027-01-09'))

    expect(published).toEqual({ document: 'terms', version: '2027-01-09', effectiveAt: '2027-01-09T10:00:00.000Z' })
    expect((await legal().acceptanceOf(danId)).accepted).toBe(true)
    expect((await legal().page('terms')).version).toBe(LEGAL_VERSIONS.terms)

    now = day('2027-01-09')
    const asked = await legal().acceptanceOf(danId)
    expect(asked).toMatchObject({ accepted: false, versions: { terms: '2027-01-09', privacy: LEGAL_VERSIONS.privacy } })
    expect((await legal().page('terms')).texts).toEqual(textsOf('Terms 2'))

    await legal().accept(danId)
    expect((await legal().acceptanceOf(danId)).accepted).toBe(true)
    const accepted = await database.legalAcceptance.findMany({ where: { userId: danId.id, document: 'terms' } })
    expect(accepted.map((row) => row.version).sort()).toEqual([LEGAL_VERSIONS.terms, '2027-01-09'].sort())
    expect(await database.legalVersion.count({ where: { document: 'terms' } })).toBe(1)

    await database.legalVersion.deleteMany()
  })

  it('cancels a version that has not taken effect and no other', async () => {
    const book = new LegalVersionBook(new PrismaLegalVersionStore(database), { now: () => now })
    const eve = await new PrismaUserRepository(database).ensure(person('cancel'), now)
    await book.publish('privacy', eve?.id ?? '', textsOf('P2'), SUMMARY, day('2027-01-03'))
    await book.publish('privacy', eve?.id ?? '', textsOf('P3'), SUMMARY, day('2027-01-04'))

    expect(await book.cancel('privacy', '2027-01-04')).toBe('cancelled')
    expect(await book.cancel('privacy', '2027-01-04')).toBe('not_found')

    now = day('2027-01-03')
    expect(await book.cancel('privacy', '2027-01-03')).toBe('took_effect')
    expect(await database.legalVersion.count({ where: { document: 'privacy' } })).toBe(1)
    await database.legalVersion.deleteMany()
  })

  it('forgets the acceptances that no first sign-in took within a month, and no other', async () => {
    await legal().recordSignUp('never@example.com')
    now = day('2027-02-20')
    await legal().recordSignUp('fresh@example.com')

    const left = await database.legalAcceptance.findMany({ select: { email: true } })
    expect([...new Set(left.map((row) => row.email))]).toEqual(['fresh@example.com'])
  })

  it('is erased with its user', async () => {
    const dee = await new PrismaUserRepository(database).ensure(person('dee'), now)
    await legal().accept({ id: dee?.id ?? '', email: dee?.email ?? null })

    await database.user.delete({ where: { id: dee?.id } })

    expect(await database.legalAcceptance.count()).toBe(0)
  })
})
