import type { INestApplication } from '@nestjs/common'
import {
  adminLibraryEntrySchema,
  adminLibraryListSchema,
  adminOutletSchema,
  apiErrorSchema,
  notificationListSchema,
  PERMISSION,
  roleSchema
} from '@quaerentor/contracts'
import { ACCESS_CONTROL, type AccessControl } from '@quaerentor/modules/access'
import type { Database } from '@quaerentor/modules/database'
import { InMemoryJobQueue } from '@quaerentor/modules/queue'
import { createApp } from '../../src/create-app.js'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { testServices } from '../support/services.js'
import { signedIn, signedInWithSecondFactor, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { createTestDatabase } from './support/test-database.js'

// The review of the library in the admin area (task 13.13), through the API: the permissions of each route, the audit entries, the user who is
// told, and what the review does to what the library suggests.

const at = new Date('2026-12-23T10:00:00Z')
const NONE = '00000000-0000-4000-8000-00000000ffff'

describe("the API's review of the library in the admin area", () => {
  let app: INestApplication
  let url: string
  let database: Database
  let drop: () => Promise<void>
  let OWNER: SignedInUser
  let VIEWER: SignedInUser
  let REVIEWER: SignedInUser
  let ANN: SignedInUser
  let BOB: SignedInUser
  const cognito = new CognitoStub()
  const queue = new InMemoryJobQueue()

  async function call(
    user: SignedInUser | null,
    method: string,
    path: string,
    body?: unknown
  ): Promise<{ status: number; body: unknown }> {
    const response = await fetch(`${url}/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...(user && { cookie: user.cookie }) },
      ...(body !== undefined && { body: JSON.stringify(body) })
    })
    return { status: response.status, body: await response.json() }
  }

  const code = (answer: { body: unknown }): string => apiErrorSchema.parse(answer.body).code
  const audited = (action: string): Promise<{ targetId: string | null; change: unknown }[]> =>
    database.auditEntry.findMany({ where: { action }, select: { targetId: true, change: true } })

  const entry = async (kind: string, address: string, extra: Record<string, unknown> = {}): Promise<string> => {
    const id = crypto.randomUUID()
    await database.libraryEntry.create({
      data: {
        id,
        kind,
        address,
        name: address,
        visibility: 'pending',
        addedBy: ANN.id,
        createdAt: at,
        updatedAt: at,
        ...extra
      }
    })
    return id
  }

  // What another user is offered: the author sees their own entries whatever their state
  const suggested = async (): Promise<string[]> =>
    ((await call(BOB, 'GET', '/library')).body as { sources: { id: string }[] }).sources.map(({ id }) => id)

  const told = async (): Promise<string[]> =>
    notificationListSchema
      .parse((await call(ANN, 'POST', '/notifications/search', {})).body)
      .items.map(({ kind }) => kind)

  async function roleOf(name: string, user: SignedInUser, permissions: string[]): Promise<void> {
    const role = roleSchema.parse((await call(OWNER, 'POST', '/admin/roles', { name, permissions })).body)
    expect((await call(OWNER, 'PUT', `/admin/admins/${user.id}/roles/${role.id}`)).status).toBe(200)
  }

  beforeAll(async () => {
    const test = await createTestDatabase('api_admin_library')
    database = test.database
    drop = test.drop
    await cognito.start()
    app = await createApp({ logger: false }, testServices({ database, identity: stubIdentity(cognito), queue }))
    await app.listen(0)
    url = await app.getUrl()
    OWNER = await signedInWithSecondFactor(url, cognito, 'owner@example.com')
    VIEWER = await signedInWithSecondFactor(url, cognito, 'viewer@example.com')
    REVIEWER = await signedInWithSecondFactor(url, cognito, 'reviewer@example.com')
    expect((await app.get<AccessControl>(ACCESS_CONTROL).firstSuperAdmin('owner@example.com')).ok).toBe(true)
    await roleOf('watchers', VIEWER, [PERMISSION.BotsView])
    await roleOf('reviewers', REVIEWER, [PERMISSION.LibraryReview])
    ANN = await signedIn(url, cognito, 'ann@example.com')
    BOB = await signedIn(url, cognito, 'bob@example.com')
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('lists the entries to an admin of the library or of the review, and to no other', async () => {
    const id = await entry('feed', 'https://list.example/rss')
    const asked = { search: 'list.example' }
    expect(code(await call(VIEWER, 'POST', '/admin/library/search', asked))).toBe('permission_missing')
    expect((await call(null, 'POST', '/admin/library/search', asked)).status).toBe(401)
    const listed = adminLibraryListSchema.parse((await call(REVIEWER, 'POST', '/admin/library/search', asked)).body)
    expect(listed.entries).toMatchObject([{ id, kind: 'feed', visibility: 'pending', byUser: true, suggested: false }])
    expect(JSON.stringify(listed)).not.toContain(ANN.id)
    expect((await call(OWNER, 'POST', '/admin/library/search', { state: 'dead' })).status).toBe(200)
    expect((await call(OWNER, 'POST', '/admin/library/search', { state: 'private' })).status).toBe(400)
  })

  it('makes a source suggested by an approval, audited, tells the user who added it, and takes it back by a rejection', async () => {
    const id = await entry('outlet', 'approved.example')
    expect(await suggested()).not.toContain(id)
    expect(code(await call(VIEWER, 'PUT', `/admin/library/${id}/review`, { approved: true }))).toBe(
      'permission_missing'
    )

    const approved = adminLibraryEntrySchema.parse(
      (await call(REVIEWER, 'PUT', `/admin/library/${id}/review`, { approved: true })).body
    )
    expect(approved).toMatchObject({ visibility: 'approved', suggested: true })
    expect(await suggested()).toContain(id)
    expect(await told()).toContain('source.approved')
    expect(await audited('library.review')).toEqual([{ targetId: id, change: { approved: true } }])

    await call(REVIEWER, 'PUT', `/admin/library/${id}/review`, { approved: false })
    expect(await suggested()).not.toContain(id)
    expect(await told()).toContain('source.rejected')
    expect(await audited('library.review')).toHaveLength(2)
  })

  it('refuses a review of an entry that is not there, of a private one, and of a body that says nothing', async () => {
    const mine = await entry('feed', 'https://mine.example/rss', { visibility: 'private' })
    expect((await call(REVIEWER, 'PUT', `/admin/library/${NONE}/review`, { approved: true })).status).toBe(404)
    expect((await call(REVIEWER, 'PUT', `/admin/library/${mine}/review`, { approved: true })).status).toBe(404)
    expect((await call(REVIEWER, 'PUT', '/admin/library/nope/review', { approved: true })).status).toBe(404)
    expect((await call(REVIEWER, 'PUT', `/admin/library/${mine}/review`, {})).status).toBe(400)
  })

  it('edits an entry for an admin of the library only, audited with the host of a new address and never the address', async () => {
    const id = await entry('feed', 'https://old.example/rss', { feedState: 'dead', failedChecks: 3 })
    const tags = { topics: ['energy'], country: 'Ukraine', language: null, content: 'news' }
    expect(code(await call(REVIEWER, 'PUT', `/admin/library/${id}`, { name: 'x' }))).toBe('permission_missing')

    const edited = adminLibraryEntrySchema.parse(
      (
        await call(OWNER, 'PUT', `/admin/library/${id}`, {
          name: 'Energy',
          address: 'https://New.example/rss?key=secret',
          tags
        })
      ).body
    )
    expect(edited).toMatchObject({
      name: 'Energy',
      address: 'https://new.example/rss?key=secret',
      tags,
      feed: { state: 'answering', failedChecks: 0, checkedAt: null }
    })
    const [log] = await audited('library.entry_edit')
    expect(log).toEqual({ targetId: id, change: { name: 'Energy', host: 'new.example', tags } })
    expect(JSON.stringify(log)).not.toContain('secret')
  })

  it('refuses an address that cannot name the entry, one that is taken, an outlet’s address, and an empty edit', async () => {
    const id = await entry('feed', 'https://one.example/rss')
    await entry('feed', 'https://two.example/rss')
    const outlet = await entry('outlet', 'site.example')
    expect(code(await call(OWNER, 'PUT', `/admin/library/${id}`, { address: 'http://one.example/rss' }))).toBe(
      'source_address'
    )
    expect((await call(OWNER, 'PUT', `/admin/library/${id}`, { address: 'https://two.example/rss' })).status).toBe(409)
    expect((await call(OWNER, 'PUT', `/admin/library/${outlet}`, { address: 'other.example' })).status).toBe(409)
    expect((await call(OWNER, 'PUT', `/admin/library/${outlet}`, { name: 'The site' })).status).toBe(200)
    expect((await call(OWNER, 'PUT', `/admin/library/${id}`, {})).status).toBe(400)
    expect((await call(OWNER, 'PUT', `/admin/library/${NONE}`, { name: 'x' })).status).toBe(404)
  })

  it('tells the user who added an outlet when an admin switches it off, and nobody when it goes on', async () => {
    const id = await entry('outlet', 'switched.example')
    const before = (await told()).filter((kind) => kind === 'source.rejected').length
    adminOutletSchema.parse((await call(OWNER, 'PUT', `/admin/outlets/${id}`, { on: false })).body)
    expect((await told()).filter((kind) => kind === 'source.rejected')).toHaveLength(before + 1)
    await call(OWNER, 'PUT', `/admin/outlets/${id}`, { on: true })
    expect((await told()).filter((kind) => kind === 'source.rejected')).toHaveLength(before + 1)
  })

  it('suggests a source by the users who chose it and not by their bots or copies, and shows others its address until an admin approves it (I-206)', async () => {
    const typed = 'A name its user typed'
    const id = await entry('feed', 'https://www.chosen.example/rss', { name: typed })
    const bot = async (user: SignedInUser, copyOf?: string): Promise<string> => {
      const botId = crypto.randomUUID()
      await database.bot.create({
        data: { id: botId, userId: user.id, name: 'Bot', state: 'active', version: 1, createdAt: at, updatedAt: at }
      })
      if (copyOf !== undefined) {
        await database.botCopy.create({
          data: { copyBotId: botId, sourceBotId: copyOf, userId: user.id, createdAt: at }
        })
      }
      await database.libraryUse.create({ data: { entryId: id, botId, createdAt: at } })
      return botId
    }
    const nameFor = async (user: SignedInUser): Promise<string | undefined> =>
      ((await call(user, 'GET', '/library')).body as { sources: { id: string; name: string }[] }).sources.find(
        (source) => source.id === id
      )?.name
    const asked = async (): Promise<unknown> =>
      adminLibraryListSchema.parse(
        (await call(REVIEWER, 'POST', '/admin/library/search', { search: 'chosen.example' })).body
      ).entries

    // One user with three bots, one of them a duplicate of another: one choice, so nobody else is offered the source, and its user sees their name
    const original = await bot(ANN)
    await bot(ANN)
    await bot(ANN, original)
    expect(await nameFor(BOB)).toBeUndefined()
    expect(await nameFor(ANN)).toBe(typed)
    expect(await asked()).toMatchObject([{ id, bots: 3, suggested: false }])

    // A second user, and a third who has only a copy of a public bot: two choices
    await bot(OWNER)
    await bot(VIEWER, original)
    expect(await nameFor(BOB)).toBeUndefined()
    expect(await asked()).toMatchObject([{ id, bots: 5, suggested: false }])

    // The third user's own bot suggests it, with the address of its site in place of the name that nobody read
    await bot(VIEWER)
    expect(await nameFor(BOB)).toBe('www.chosen.example')
    expect(await nameFor(ANN)).toBe(typed)
    expect(await asked()).toMatchObject([{ id, bots: 6, suggested: true }])

    // The admin's approval makes the name fit for others
    expect((await call(REVIEWER, 'PUT', `/admin/library/${id}/review`, { approved: true })).status).toBe(200)
    expect(await nameFor(BOB)).toBe(typed)
  })
})
