import { randomUUID } from 'node:crypto'
import { PrismaRoleRepository } from '../../src/access/infrastructure/prisma-role-repository.js'
import { PrismaAccountLookup } from '../../src/accounts/infrastructure/prisma-account-lookup.js'
import { PrismaSessionRepository } from '../../src/accounts/infrastructure/prisma-session-repository.js'
import { PrismaUserRepository } from '../../src/accounts/infrastructure/prisma-user-repository.js'
import { PrismaInvitationStore } from '../../src/bot-invitations/infrastructure/prisma-invitation-store.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { createTestDatabase } from './support/test-database.js'

const at = new Date('2026-12-27T10:00:00Z')
/** The address of an account, and others that a pattern made of them would take for it. */
const HELD = 'john.doe@example.com'
const LIKE_HELD = ['john_doe@example.com', 'john%@example.com', '%@example.com'] as const

describe('an account is found by its exact email', () => {
  let database: Database
  let drop: () => Promise<void>
  const john = randomUUID()

  beforeAll(async () => {
    const test = await createTestDatabase('exact_email')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
  })

  beforeEach(async () => {
    await database.user.deleteMany()
    await add(john, HELD, 'google-john', true)
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  const add = async (id: string, email: string, subject: string, googleOnly = false): Promise<void> => {
    await database.user.create({
      data: { id, email, subject, googleOnly, language: 'en', timeZone: 'Europe/Kyiv', createdAt: at }
    })
  }

  const signUp = (email: string): ReturnType<PrismaUserRepository['ensure']> =>
    new PrismaUserRepository(database).ensure(
      { subject: 'password', email, language: null, emailConfirmed: true, googleOnly: false },
      at
    )

  const addSession = (id: string, userId: string): Promise<unknown> =>
    database.session.create({
      data: {
        id,
        secretDigest: id,
        userId,
        device: 'Firefox',
        accessToken: 'a',
        refreshToken: 'r',
        createdAt: at,
        lastUsedAt: at,
        expiresAt: new Date('2026-12-28T10:00:00Z')
      }
    })

  describe.each(LIKE_HELD)('and not by %s', (email) => {
    it('when a person signs up with a password: they get an account of their own', async () => {
      const user = await signUp(email)

      expect(user).toMatchObject({ email })
      expect(user?.id).not.toBe(john)
      expect(await database.user.findUnique({ where: { subject: 'password' } })).toMatchObject({ id: user?.id })
      expect(await database.user.findUnique({ where: { id: john } })).toMatchObject({
        email: HELD,
        subject: 'google-john',
        googleOnly: true,
        formerSubject: null
      })
    })

    it('when an account is looked up, for a sign-in, an admin or a role', async () => {
      expect(await new PrismaUserRepository(database).findByEmail(email)).toEqual([])
      expect(await new PrismaAccountLookup(database).idOfEmail(email)).toBeNull()
      expect(await new PrismaRoleRepository(database).usersOf(email)).toEqual([])
    })

    it('when sessions are ended', async () => {
      const own = randomUUID()
      await add(own, email, 'own')
      const [kept, ended] = [randomUUID(), randomUUID()]
      await addSession(kept, john)
      await addSession(ended, own)

      const sessions = await new PrismaSessionRepository(database).endOfEmail(email)

      expect(sessions.map(({ id }) => id)).toEqual([ended])
      expect((await database.session.findMany()).map(({ id }) => id)).toEqual([kept])
    })
  })

  it('whatever the case of its letters', async () => {
    const email = 'John.Doe@Example.com'
    const session = randomUUID()
    await addSession(session, john)

    expect((await new PrismaUserRepository(database).findByEmail(email)).map(({ id }) => id)).toEqual([john])
    expect(await new PrismaAccountLookup(database).idOfEmail(email)).toBe(john)
    expect((await new PrismaRoleRepository(database).usersOf(email)).map(({ id }) => id)).toEqual([john])
    expect((await new PrismaSessionRepository(database).endOfEmail(email)).map(({ id }) => id)).toEqual([session])
    // The account that only Google signed in goes to the same person's password, as before
    expect(await signUp(email)).toMatchObject({ id: john, email })
  })

  it('and takes the oldest of two accounts with one email', async () => {
    const older = randomUUID()
    await add(older, HELD, 'older', true)
    await database.user.update({ where: { id: older }, data: { createdAt: new Date('2026-12-01T10:00:00Z') } })

    expect(await new PrismaAccountLookup(database).idOfEmail(HELD)).toBe(older)
    // The one of them that only Google signed in first is the one a password goes to
    expect(await signUp(HELD)).toMatchObject({ id: older })
  })

  it('and tells an admin of no more than two accounts with one email', async () => {
    await add(randomUUID(), HELD, 'second')
    await add(randomUUID(), HELD, 'third')

    expect(await new PrismaRoleRepository(database).usersOf(HELD)).toHaveLength(2)
  })

  it('and gives an invitation to the account whose email is confirmed before an older one', async () => {
    const confirmed = randomUUID()
    await add(confirmed, HELD, 'confirmed')
    await database.user.update({
      where: { id: confirmed },
      data: { emailConfirmed: true, createdAt: new Date('2026-12-28T10:00:00Z') }
    })
    await database.user.update({ where: { id: john }, data: { emailConfirmed: false } })

    expect(await new PrismaInvitationStore(database).accountOfEmail(HELD)).toMatchObject({ id: confirmed })
  })
})
