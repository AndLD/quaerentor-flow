import type { User } from '../../src/accounts/domain/user.js'
import type { StoredSession } from '../../src/accounts/application/session-repository.js'
import { PrismaSessionRepository } from '../../src/accounts/infrastructure/prisma-session-repository.js'
import { PrismaUserRepository } from '../../src/accounts/infrastructure/prisma-user-repository.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { createTestDatabase } from './support/test-database.js'

const at = new Date('2026-12-12T10:00:00Z')
const later = new Date('2026-12-13T10:00:00Z')
const ANN = { subject: 'ann', email: 'ann@example.com', language: null, emailConfirmed: true, googleOnly: false }

describe('the repositories of the users and their sessions', () => {
  let database: Database
  let drop: () => Promise<void>
  let users: PrismaUserRepository
  let sessions: PrismaSessionRepository

  beforeAll(async () => {
    const test = await createTestDatabase('sessions')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    users = new PrismaUserRepository(database)
    sessions = new PrismaSessionRepository(database)
  })

  beforeEach(async () => {
    await database.user.deleteMany()
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  /** The user of a person, whose account the open sign-up always makes. */
  const ensured = async (...[person, at]: Parameters<PrismaUserRepository['ensure']>): Promise<User> => {
    const user = await users.ensure(person, at)
    if (user === null) throw new Error('The sign-up made no account')
    return user
  }

  const session = (id: string, userId: string, expiresAt = later): StoredSession => ({
    id: `00000000-0000-4000-8000-0000000000${id}`,
    secretDigest: `digest-${id}`,
    userId,
    device: 'Firefox',
    accessToken: 'a',
    refreshToken: 'r',
    createdAt: at,
    lastUsedAt: at,
    expiresAt,
    googleConfirmedAt: null,
    secondFactor: false
  })

  it("makes a user's record once, however many sign in first at the same time, and keeps its email new", async () => {
    const [first, second] = await Promise.all([ensured(ANN, at), ensured(ANN, at)])
    const changed = await ensured({ ...ANN, email: 'ann@example.org', language: 'en' }, later)

    expect(first).toMatchObject({ email: 'ann@example.com', language: 'uk', timeZone: 'Europe/Kyiv', createdAt: at })
    expect(second.id).toBe(first.id)
    expect(changed).toEqual({ ...first, email: 'ann@example.org' })
    expect(await ensured({ ...ANN, subject: 'bob', email: 'bob@example.com', language: 'en' }, at)).toMatchObject({
      language: 'en'
    })
    expect(await database.user.count()).toBe(2)
  })

  it("changes what a user sets of their record and nothing else, and keeps an avatar's key and never its address", async () => {
    const ann = await ensured(ANN, at)
    const key = 'avatars/22222222-2222-4222-8222-222222222222.jpg'

    const changed = await users.change(ann.id, {
      name: 'Ann',
      avatarKey: key,
      language: 'en',
      timeZone: 'Europe/London'
    })
    const emailed = await users.change(ann.id, { email: 'ann@example.net' })

    expect(changed).toEqual({ ...ann, name: 'Ann', avatarKey: key, language: 'en', timeZone: 'Europe/London' })
    expect(emailed).toEqual({ ...changed, email: 'ann@example.net' })
    expect(await users.change(ann.id, { name: null, avatarKey: null })).toMatchObject({ name: null, avatarKey: null })
    await users.change(ann.id, { avatarKey: key })
    const row = await database.user.findUniqueOrThrow({ where: { id: ann.id } })
    expect(row.avatarKey).toBe(key)
    expect(JSON.stringify(row)).not.toMatch(/https?:|\/api\//)
    expect((await ensured(ANN, later)).avatarKey).toBe(key)
  })

  it('finds a session by its digest with its user, writes its use, and ends it', async () => {
    const ann = await ensured(ANN, at)
    await sessions.open(session('01', ann.id))

    await sessions.touch(session('01', ann.id).id, { lastUsedAt: later })

    expect(await sessions.find('digest-01')).toEqual({
      session: { ...session('01', ann.id), lastUsedAt: later },
      user: ann,
      subject: 'ann'
    })
    await sessions.end(session('01', ann.id).id)
    expect(await sessions.find('digest-01')).toBeNull()
    await expect(sessions.touch(session('01', ann.id).id, { lastUsedAt: later })).resolves.toBeUndefined()
  })

  it("forgets a user's ended sessions when they sign in again, and all of them with the user", async () => {
    const ann = await ensured(ANN, at)
    const bob = await ensured({ ...ANN, subject: 'bob' }, at)
    await database.session.createMany({
      data: [session('01', ann.id, at), session('02', ann.id), session('03', bob.id, at)]
    })

    await sessions.open(session('04', ann.id))

    const left = async (): Promise<string[]> =>
      (await database.session.findMany({ orderBy: { id: 'asc' } })).map((row) => row.secretDigest)
    expect(await left()).toEqual(['digest-02', 'digest-03', 'digest-04'])
    await database.user.delete({ where: { id: ann.id } })
    expect(await left()).toEqual(['digest-03'])
  })

  it("lists a user's sessions that have not ended, and ends some, all, or all of an email's account", async () => {
    const ann = await ensured(ANN, at)
    const bob = await ensured({ ...ANN, subject: 'bob', email: 'bob@example.com' }, at)
    await sessions.open(session('11', ann.id))
    await sessions.open({ ...session('12', ann.id), lastUsedAt: later })
    await sessions.open(session('13', ann.id))
    await sessions.open(session('14', bob.id))
    const ids = async (userId: string): Promise<string[]> =>
      (await sessions.listOf(userId, at)).map(({ id }) => id.slice(-2))

    expect(await ids(ann.id)).toEqual(['12', '11', '13'])
    expect(await sessions.listOf(ann.id, later)).toEqual([])
    expect(
      (await sessions.endOf(ann.id, [session('11', ann.id).id, session('14', bob.id).id])).map(({ id }) => id.slice(-2))
    ).toEqual(['11'])
    expect(await ids(bob.id)).toEqual(['14'])
    expect((await sessions.endOfEmail('ANN@example.com')).map(({ id }) => id.slice(-2)).sort()).toEqual(['12', '13'])
    expect(await sessions.endOf(bob.id)).toHaveLength(1)
    expect(await database.session.count()).toBe(0)
  })

  describe('a password added to a record that only Google signed in', () => {
    const GOOGLE = { ...ANN, subject: 'google-ann', googleOnly: true }

    it('moves the record to its new identity, the email in any case, and remembers the one before', async () => {
      const made = await ensured(GOOGLE, at)
      expect(await users.holderOf('google-ann')).toBe(made.id)
      expect(await users.isFormer('google-ann')).toBe(false)

      const [first, second] = await Promise.all([
        ensured({ ...ANN, email: 'Ann@example.com' }, later),
        ensured({ ...ANN, email: 'Ann@example.com' }, later)
      ])

      expect([first.id, second.id]).toEqual([made.id, made.id])
      expect(await database.user.count()).toBe(1)
      expect(await users.holderOf('ann')).toBe(made.id)
      expect(await users.holderOf('google-ann')).toBeNull()
      expect(await users.isFormer('google-ann')).toBe(true)
    })

    it('never takes a record by an email that is not confirmed, by Google, or from a user with a password', async () => {
      const made = await ensured(GOOGLE, at)

      expect((await ensured({ ...ANN, subject: 'unconfirmed', emailConfirmed: false }, at)).id).not.toBe(made.id)
      expect((await ensured({ ...GOOGLE, subject: 'another-google' }, at)).id).not.toBe(made.id)
      expect(await users.holderOf('google-ann')).toBe(made.id)

      const bob = { ...ANN, subject: 'bob', email: 'bob@example.com' }
      const withPassword = await ensured(bob, at)
      expect((await ensured({ ...bob, subject: 'bob-2' }, at)).id).not.toBe(withPassword.id)
    })
  })
})
