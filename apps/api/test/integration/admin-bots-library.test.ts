import { readFileSync } from 'node:fs'
import type { INestApplication } from '@nestjs/common'
import {
  adminBotsLibraryListSchema,
  adminLibraryBotSchema,
  adminUserDetailSchema,
  API_ERROR_CODE,
  apiErrorSchema,
  botProfileSchema,
  botSchema,
  libraryLandingSchema,
  libraryPageSchema,
  notificationListSchema,
  PERMISSION,
  publishRightSchema,
  roleSchema,
  type Bot
} from '@quaerentor/contracts'
import { ACCESS_CONTROL, type AccessControl } from '@quaerentor/modules/access'
import type { Database } from '@quaerentor/modules/database'
import { createApp } from '../../src/create-app.js'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { raiseLimits } from '../../../../packages/modules/test/support/plans/raise-limits.js'
import { testServices } from '../support/services.js'
import { signedIn, signedInWithSecondFactor, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { createTestDatabase } from './support/test-database.js'

// The bots library in the admin area (task 25.7), through the API: the permissions of each route, the entry of each act in the audit log, what the
// public sees right after it, and the notices that the owner gets.

const owner = JSON.parse(
  readFileSync(
    new URL('../../../../packages/contracts/test/fixtures/owner-configuration.json', import.meta.url),
    'utf8'
  )
) as Record<string, unknown>
const NONE = '00000000-0000-4000-8000-00000000ffff'

describe("the API's bots library in the admin area", () => {
  let app: INestApplication
  let url: string
  let database: Database
  let drop: () => Promise<void>
  let OWNER: SignedInUser
  let VIEWER: SignedInUser
  let MANAGER: SignedInUser
  let OTHER_ADMIN: SignedInUser
  let ONLY_MANAGE: SignedInUser
  let ANN: SignedInUser
  let BOB: SignedInUser
  const cognito = new CognitoStub()

  async function call(
    user: SignedInUser | null,
    method: string,
    path: string,
    body?: unknown
  ): Promise<{ status: number; body: unknown; text: string }> {
    const response = await fetch(`${url}/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...(user && { cookie: user.cookie }) },
      ...(body !== undefined && { body: JSON.stringify(body) })
    })
    const text = await response.text()
    return { status: response.status, body: JSON.parse(text) as unknown, text }
  }

  const code = (answer: { body: unknown }): string => apiErrorSchema.parse(answer.body).code
  const audited = (action: string): Promise<{ targetId: string | null; change: unknown }[]> =>
    database.auditEntry.findMany({ where: { action }, select: { targetId: true, change: true } })
  const told = async (user: SignedInUser): Promise<{ kind: string; params: Record<string, unknown> }[]> =>
    notificationListSchema.parse((await call(user, 'POST', '/notifications/search', {})).body).items

  /** A bot of a user, published to the library under the name of its user. */
  async function published(user: SignedInUser, name: string, tags: string[] = []): Promise<Bot> {
    const bot = botSchema.parse(
      (
        await call(user, 'POST', '/bots', {
          name,
          configuration: { ...owner, tags, language: 'uk', timeZone: 'Europe/Kyiv' }
        })
      ).body
    )
    expect((await call(user, 'PUT', `/bots/${bot.id}/profile`, { published: true })).status).toBe(200)
    return bot
  }

  const listed = async (
    search: Record<string, unknown> = {}
  ): Promise<ReturnType<typeof adminBotsLibraryListSchema.parse>> =>
    adminBotsLibraryListSchema.parse((await call(MANAGER, 'POST', '/admin/bots-library/search', search)).body)
  const publicStatus = async (bot: Bot): Promise<number> =>
    (await call(null, 'GET', `/bots-library/bots/${bot.id}`)).status
  const publicNames = async (): Promise<string[]> =>
    libraryPageSchema
      .parse((await call(null, 'POST', '/bots-library/search', { text: '', tags: [], order: 'newest', page: 1 })).body)
      .cards.map(({ name }) => name)

  async function roleOf(name: string, user: SignedInUser, permissions: string[]): Promise<void> {
    const role = roleSchema.parse((await call(OWNER, 'POST', '/admin/roles', { name, permissions })).body)
    expect((await call(OWNER, 'PUT', `/admin/admins/${user.id}/roles/${role.id}`)).status).toBe(200)
  }

  beforeAll(async () => {
    const test = await createTestDatabase('api_admin_bots_library')
    database = test.database
    drop = test.drop
    await cognito.start()
    app = await createApp({ logger: false }, testServices({ database, identity: stubIdentity(cognito) }))
    await app.listen(0)
    url = await app.getUrl()
    OWNER = await signedInWithSecondFactor(url, cognito, 'owner@example.com')
    VIEWER = await signedInWithSecondFactor(url, cognito, 'viewer@example.com')
    MANAGER = await signedInWithSecondFactor(url, cognito, 'manager@example.com')
    OTHER_ADMIN = await signedInWithSecondFactor(url, cognito, 'other@example.com')
    ONLY_MANAGE = await signedInWithSecondFactor(url, cognito, 'only-manage@example.com')
    expect((await app.get<AccessControl>(ACCESS_CONTROL).firstSuperAdmin('owner@example.com')).ok).toBe(true)
    await roleOf('library watchers', VIEWER, [PERMISSION.BotsLibraryView])
    await roleOf('library managers', MANAGER, [PERMISSION.BotsLibraryView, PERMISSION.BotsLibraryManage])
    await roleOf('library doers', ONLY_MANAGE, [PERMISSION.BotsLibraryManage])
    await roleOf('bot watchers', OTHER_ADMIN, [PERMISSION.BotsView, PERMISSION.UsersView])
    ANN = await signedIn(url, cognito, 'ann@example.com')
    BOB = await signedIn(url, cognito, 'bob@example.com')
    await raiseLimits(database, ANN.id)
    await raiseLimits(database, BOB.id)
  })

  beforeEach(async () => {
    await database.notification.deleteMany()
    await database.auditEntry.deleteMany({ where: { action: { startsWith: 'bots_library.' } } })
    await database.auditEntry.deleteMany({ where: { action: { startsWith: 'user.publish_right' } } })
    await database.delivery.deleteMany()
    await database.run.deleteMany()
    await database.botProfile.deleteMany()
    await database.botLandingList.deleteMany()
    await database.botLandingSettings.deleteMany()
    await database.botVersion.deleteMany()
    await database.bot.deleteMany()
    for (const [user, name] of [
      [ANN, 'Ann Smith'],
      [BOB, 'Bob Jones']
    ] as const) {
      await database.user.update({
        where: { id: user.id },
        data: { name, avatarKey: null, mayPublish: true, publishDeniedReason: null }
      })
    }
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('lists the bots to an admin who holds the permission of the page, and to no other', async () => {
    await published(ANN, 'News of Ann')
    const asked = { search: 'news' }

    expect((await call(null, 'POST', '/admin/bots-library/search', asked)).status).toBe(401)
    expect((await call(ANN, 'POST', '/admin/bots-library/search', asked)).status).toBe(403)
    expect(code(await call(OTHER_ADMIN, 'POST', '/admin/bots-library/search', asked))).toBe('permission_missing')
    expect((await call(VIEWER, 'POST', '/admin/bots-library/search', asked)).status).toBe(200)
    // The page opens to either permission, so its list is read by either
    expect((await call(ONLY_MANAGE, 'POST', '/admin/bots-library/search', asked)).status).toBe(200)
    expect((await call(MANAGER, 'POST', '/admin/bots-library/search', { show: 'archive' })).status).toBe(400)
    expect((await call(MANAGER, 'POST', '/admin/bots-library/search', { page: 0 })).status).toBe(400)
  })

  it('shows the owner of a bot, also of an anonymous one, which the public answers never name', async () => {
    const open = await published(ANN, 'Open news')
    const quiet = await published(BOB, 'Quiet news')
    expect((await call(BOB, 'PUT', `/bots/${quiet.id}/profile`, { anonymous: true })).status).toBe(200)

    const { bots, statistics } = await listed()

    expect(
      bots.map(({ botId, owner: who, anonymous, state }) => ({ botId, who: who.email, anonymous, state }))
    ).toEqual(
      expect.arrayContaining([
        { botId: open.id, who: 'ann@example.com', anonymous: false, state: 'public' },
        { botId: quiet.id, who: 'bob@example.com', anonymous: true, state: 'public' }
      ])
    )
    expect(statistics).toMatchObject({ public: 2, blocked: 0, hidden: 0, promoted: 0, landing: 0 })
    const view = (await call(null, 'GET', `/bots-library/bots/${quiet.id}`)).text
    expect(view).not.toContain('bob@example.com')
    expect(view).not.toContain(BOB.id)
    expect(
      (await call(null, 'POST', '/bots-library/search', { text: '', tags: [], order: 'newest', page: 1 })).text
    ).not.toContain('bob@example.com')
  })

  it('searches, filters and orders the list, and counts the likes and the copies as 25.5 and 25.6 write them', async () => {
    const first = await published(ANN, 'Weather of Kyiv', ['weather'])
    const second = await published(BOB, 'Coins of the day', ['money'])
    await database.botLike.create({ data: { botId: second.id, userId: ANN.id, createdAt: new Date() } })
    await database.botLike.create({ data: { botId: first.id, userId: BOB.id, createdAt: new Date() } })
    await database.botLike.create({ data: { botId: second.id, userId: OTHER_ADMIN.id, createdAt: new Date() } })

    expect((await listed({ sort: 'likes' })).bots.map(({ botId }) => botId)).toEqual([second.id, first.id])
    expect((await listed({ sort: 'likes' })).bots[0]).toMatchObject({ likes: 2, copies: 0, copiers: 0 })
    expect((await listed({ search: 'KYIV' })).bots.map(({ botId }) => botId)).toEqual([first.id])
    expect((await listed({ search: 'bob@example' })).bots.map(({ botId }) => botId)).toEqual([second.id])
    expect((await listed({ search: ANN.id })).bots.map(({ botId }) => botId)).toEqual([first.id])
    expect((await listed({ tag: 'MONEY' })).bots.map(({ botId }) => botId)).toEqual([second.id])
    expect((await listed({ show: 'blocked' })).total).toBe(0)
    expect((await listed({ search: '%' })).total).toBe(0)
    expect(await listed({ page: 2 })).toMatchObject({ bots: [], total: 2, page: 2, pages: 1 })
    expect((await listed()).statistics).toMatchObject({ public: 2, likes: 3 })
  })

  it('blocks a bot with a reason: audited, gone from the public at once, still running, and its owner is told why', async () => {
    const bot = await published(ANN, 'News of Ann')
    const path = `/admin/bots-library/${bot.id}/block`
    expect(await publicNames()).toContain('News of Ann')

    expect(code(await call(VIEWER, 'PUT', path, { reason: 'Spam' }))).toBe('permission_missing')
    expect((await call(MANAGER, 'PUT', path, {})).status).toBe(400)
    expect((await call(MANAGER, 'PUT', path, { reason: '   ' })).status).toBe(400)
    expect((await call(MANAGER, 'PUT', path, { reason: 'x'.repeat(301) })).status).toBe(400)
    expect(await publicStatus(bot)).toBe(200)

    const blocked = adminLibraryBotSchema.parse((await call(MANAGER, 'PUT', path, { reason: '  Spam  ' })).body)

    expect(blocked).toMatchObject({ botId: bot.id, state: 'blocked', blockedReason: 'Spam', hiddenBy: null })
    expect(await publicStatus(bot)).toBe(404)
    expect(await publicNames()).not.toContain('News of Ann')
    expect(await audited('bots_library.block')).toEqual([
      { targetId: bot.id, change: { name: 'News of Ann', reason: 'Spam' } }
    ])
    expect(await told(ANN)).toEqual([
      expect.objectContaining({ kind: 'bot.library_blocked', params: { botName: 'News of Ann', reason: 'Spam' } })
    ])
    // The runs go on: the bot is not paused, and its owner still reads it, with the reason it is not seen
    expect((await database.bot.findUniqueOrThrow({ where: { id: bot.id } })).state).toBe('active')
    expect(botProfileSchema.parse((await call(ANN, 'GET', `/bots/${bot.id}/profile`)).body)).toMatchObject({
      blocked: true,
      blockedReason: 'Spam',
      public: false,
      blockedBy: 'bot-blocked'
    })
    expect(await listed({ show: 'blocked' })).toMatchObject({ total: 1, statistics: { blocked: 1, public: 0 } })

    // Blocked already: nobody is told again, the first reason stands
    expect((await call(MANAGER, 'PUT', path, { reason: 'Another reason' })).body).toMatchObject({
      blockedReason: 'Spam'
    })
    expect(await told(ANN)).toHaveLength(1)
    // The log says that the repeat changed nothing, and keeps no reason that was never stored
    expect(await audited('bots_library.block')).toEqual([
      { targetId: bot.id, change: { name: 'News of Ann', reason: 'Spam' } },
      { targetId: bot.id, change: { name: 'News of Ann', unchanged: true } }
    ])
  })

  it('ends the block: the bot returns if its user published it, and its owner is told', async () => {
    const bot = await published(ANN, 'News of Ann')
    const path = `/admin/bots-library/${bot.id}/block`
    await call(MANAGER, 'PUT', path, { reason: 'Spam' })

    expect(code(await call(VIEWER, 'DELETE', path))).toBe('permission_missing')
    const open = adminLibraryBotSchema.parse((await call(MANAGER, 'DELETE', path)).body)

    expect(open).toMatchObject({ state: 'public', blockedAt: null, blockedReason: null })
    expect(await publicStatus(bot)).toBe(200)
    expect((await told(ANN)).map(({ kind }) => kind).sort()).toEqual(['bot.library_blocked', 'bot.library_unblocked'])
    expect(await audited('bots_library.unblock')).toEqual([{ targetId: bot.id, change: { name: 'News of Ann' } }])
    // Ended already: nobody is told again
    await call(MANAGER, 'DELETE', path)
    expect(await told(ANN)).toHaveLength(2)
    expect(await audited('bots_library.unblock')).toEqual([
      { targetId: bot.id, change: { name: 'News of Ann' } },
      { targetId: bot.id, change: { name: 'News of Ann', unchanged: true } }
    ])
  })

  it('keeps a user from switching a blocked bot on, and lets a bot that was off stay off after the block ends', async () => {
    const bot = await published(ANN, 'News of Ann')
    await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { published: false })
    await call(MANAGER, 'PUT', `/admin/bots-library/${bot.id}/block`, { reason: 'Spam' })

    expect(await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { published: true })).toMatchObject({
      status: 403,
      body: { code: API_ERROR_CODE.PublishRefused }
    })
    expect((await call(MANAGER, 'DELETE', `/admin/bots-library/${bot.id}/block`)).status).toBe(200)
    expect(await publicStatus(bot)).toBe(404)
  })

  it('promotes a bot to a place, so that the library shows it first, and takes it out', async () => {
    const plain = await published(ANN, 'Plain news')
    const later = await published(BOB, 'Newest news')
    const path = `/admin/bots-library/${plain.id}/promotion`
    expect(await publicNames()).toEqual(['Newest news', 'Plain news'])

    expect(code(await call(VIEWER, 'PUT', path, { order: 1 }))).toBe('permission_missing')
    for (const bad of [{}, { order: 0 }, { order: 10_000 }, { order: 1.5 }, { order: '2' }]) {
      expect((await call(MANAGER, 'PUT', path, bad)).status).toBe(400)
    }
    const promoted = adminLibraryBotSchema.parse((await call(MANAGER, 'PUT', path, { order: 3 })).body)

    expect(promoted).toMatchObject({ botId: plain.id, promotedOrder: 3 })
    expect(await publicNames()).toEqual(['Plain news', 'Newest news'])
    expect(await audited('bots_library.promote')).toEqual([
      { targetId: plain.id, change: { name: 'Plain news', order: 3 } }
    ])
    await call(MANAGER, 'PUT', `/admin/bots-library/${later.id}/promotion`, { order: 1 })
    expect(await publicNames()).toEqual(['Newest news', 'Plain news'])
    expect((await listed({ sort: 'promoted' })).bots.map(({ botId }) => botId)).toEqual([later.id, plain.id])
    expect((await listed()).statistics.promoted).toBe(2)

    expect((await call(MANAGER, 'DELETE', path)).body).toMatchObject({ promotedOrder: null })
    expect(await publicNames()).toEqual(['Newest news', 'Plain news'])
    expect(await audited('bots_library.unpromote')).toEqual([{ targetId: plain.id, change: { name: 'Plain news' } }])
    // The owner is told that the bot is recommended, by the name of its public snapshot, once: not of a place that changed, nor of the mark taken away
    expect(await told(ANN)).toEqual([
      expect.objectContaining({ kind: 'bot.library_promoted', params: { botName: 'Plain news', botId: plain.id } })
    ])
    expect(await told(BOB)).toEqual([
      expect.objectContaining({ kind: 'bot.library_promoted', params: { botName: 'Newest news', botId: later.id } })
    ])
  })

  /** The lists of the landing page as the admin reads them; the list of a language is saved whole against its version. */
  const lists = async (): Promise<{
    settings: { shown: number; reserve: number }
    lists: { language: string; version: number; bots: { botId: string; name: string; public: boolean }[] }[]
  }> => (await call(MANAGER, 'GET', '/admin/bots-library/landing')).body as Awaited<ReturnType<typeof lists>>
  const saveList = async (
    user: SignedInUser,
    language: string,
    botIds: readonly string[],
    version?: number
  ): Promise<{ status: number; body: unknown }> =>
    call(user, 'PUT', `/admin/bots-library/landing/${language}`, {
      version: version ?? (await lists()).lists.find((list) => list.language === language)?.version ?? 0,
      bots: botIds
    })

  it('puts a bot in the list of a language, audited, takes it out, and tells its owner once (I-234)', async () => {
    const bot = await published(ANN, 'News of Ann')

    expect(code(await saveList(VIEWER, 'uk', [bot.id]))).toBe('permission_missing')
    expect((await saveList(MANAGER, 'uk', [bot.id])).status).toBe(200)
    expect(await audited('bots_library.landing_list')).toEqual([
      { targetId: null, change: { language: 'uk', bots: ['News of Ann'] } }
    ])
    expect((await listed({ show: 'landing' })).total).toBe(1)
    expect((await listed()).statistics.landing).toBe(1)
    expect((await listed()).bots[0]).toMatchObject({ landing: ['uk'] })

    expect((await saveList(MANAGER, 'uk', [])).status).toBe(200)
    expect(await audited('bots_library.landing_list')).toHaveLength(2)
    expect((await listed({ show: 'landing' })).total).toBe(0)
    // The owner is told that the bot was chosen for the landing page, once, and not of its being taken out
    expect(await told(ANN)).toEqual([
      expect.objectContaining({ kind: 'bot.library_on_landing', params: { botName: 'News of Ann', botId: bot.id } })
    ])
  })

  it('reads the lists with a view or a manage permission, and sets the two numbers, audited, in their ranges (I-234)', async () => {
    expect((await call(VIEWER, 'GET', '/admin/bots-library/landing')).status).toBe(200)
    expect(code(await call(OTHER_ADMIN, 'GET', '/admin/bots-library/landing'))).toBe('permission_missing')
    expect((await lists()).settings).toEqual({ shown: 6, reserve: 0 })
    expect((await lists()).lists.map(({ language }) => language)).toEqual(['uk', 'en', 'ru', 'fr', 'de', 'pl'])

    const numbers = '/admin/bots-library/landing-settings'
    expect(code(await call(VIEWER, 'PUT', numbers, { shown: 3, reserve: 1 }))).toBe('permission_missing')
    expect((await call(MANAGER, 'PUT', numbers, { shown: 3, reserve: 1 })).status).toBe(200)
    expect((await lists()).settings).toEqual({ shown: 3, reserve: 1 })
    expect(await audited('bots_library.landing_settings')).toEqual([
      { targetId: null, change: { shown: 3, reserve: 1 } }
    ])
    for (const refused of [
      { shown: 0, reserve: 0 },
      { shown: 13, reserve: 0 },
      { shown: 6, reserve: -1 },
      { shown: 6, reserve: 13 },
      { shown: 6.5, reserve: 0 },
      { shown: 6 }
    ]) {
      expect((await call(MANAGER, 'PUT', numbers, refused)).status).toBe(400)
    }
    expect((await lists()).settings).toEqual({ shown: 3, reserve: 1 })
  })

  it('refuses a full list, a bot that is not public, a list that changed meanwhile and a language the site lacks, each by its code (I-234)', async () => {
    const [first, second, third] = [
      await published(ANN, 'First of Ann'),
      await published(BOB, 'Second of Bob'),
      await published(ANN, 'Third of Ann')
    ]
    await call(MANAGER, 'PUT', '/admin/bots-library/landing-settings', { shown: 2, reserve: 0 })
    const { version } = (await lists()).lists[0] ?? { version: 0 }

    expect((await saveList(MANAGER, 'uk', [first.id, second.id], version)).status).toBe(200)
    expect(code(await saveList(MANAGER, 'uk', [first.id, second.id, third.id]))).toBe('landing_list_full')
    // The second admin read the list before the first saved it
    expect(code(await saveList(ONLY_MANAGE, 'uk', [third.id], version))).toBe('landing_list_stale')
    expect((await call(MANAGER, 'PUT', `/admin/bots-library/${third.id}/block`, { reason: 'Spam' })).status).toBe(200)
    expect(code(await saveList(MANAGER, 'en', [third.id]))).toBe('landing_bot_not_public')
    expect((await call(MANAGER, 'PUT', '/admin/bots-library/landing/xx', { version: 0, bots: [] })).status).toBe(404)
    expect(
      (await call(MANAGER, 'PUT', '/admin/bots-library/landing/uk', { version: 0, bots: [first.id, first.id] })).status
    ).toBe(400)
    expect((await lists()).lists.find(({ language }) => language === 'uk')?.bots.map(({ name }) => name)).toEqual([
      'First of Ann',
      'Second of Bob'
    ])
  })

  it('gives the order of one list to all the others, audited (I-234)', async () => {
    const [first, second] = [await published(ANN, 'First of Ann'), await published(BOB, 'Second of Bob')]
    await saveList(MANAGER, 'uk', [second.id, first.id])
    await saveList(MANAGER, 'pl', [first.id, second.id])
    const path = '/admin/bots-library/landing/uk/copy'
    const version = (await lists()).lists[0]?.version ?? 0

    expect(code(await call(VIEWER, 'POST', path, { version }))).toBe('permission_missing')
    expect(code(await call(MANAGER, 'POST', path, { version: version + 1 }))).toBe('landing_list_stale')
    expect((await call(MANAGER, 'POST', path, { version })).status).toBe(200)
    expect((await lists()).lists.find(({ language }) => language === 'pl')?.bots.map(({ name }) => name)).toEqual([
      'Second of Bob',
      'First of Ann'
    ])
    expect(await audited('bots_library.landing_copy')).toEqual([
      {
        targetId: null,
        // The list of Polish was written by the same act, which the entry names
        change: {
          language: 'uk',
          bots: ['Second of Bob', 'First of Ann'],
          alsoWritten: { pl: ['Second of Bob', 'First of Ann'] }
        }
      }
    ])
  })

  it('shows the bots of a language’s list to everyone on the landing page route, in the admin’s order, and only while they are public (task 25.8, I-234)', async () => {
    const first = await published(ANN, 'First of Ann')
    const second = await published(BOB, 'Second of Bob')
    const plain = await published(ANN, 'Plain of Ann')
    const landing = async (language = 'uk'): Promise<{ names: string[]; cache: string | null; status: number }> => {
      const response = await fetch(`${url}/api/bots-library/landing/${language}`)
      const cards = response.ok ? libraryLandingSchema.parse(await response.json()).cards : []
      return {
        names: cards.map(({ name }) => name),
        cache: response.headers.get('cache-control'),
        status: response.status
      }
    }

    expect(await landing()).toEqual({ names: [], cache: 'no-store', status: 200 })
    await saveList(MANAGER, 'uk', [second.id, first.id])
    await saveList(MANAGER, 'en', [first.id])
    expect((await landing()).names).toEqual(['Second of Bob', 'First of Ann'])
    expect((await landing('en')).names).toEqual(['First of Ann'])
    expect((await landing('pl')).names).toEqual([])
    expect((await landing('xx')).status).toBe(404)
    expect(plain.id).not.toBe(first.id)

    await call(MANAGER, 'PUT', `/admin/bots-library/${second.id}/block`, { reason: 'Spam' })
    expect((await landing()).names).toEqual(['First of Ann'])
    await call(ANN, 'PUT', `/bots/${first.id}/profile`, { published: false })
    expect((await landing()).names).toEqual([])
    // A bot that stops being public keeps its place, and shows in it when it is public again
    await call(ANN, 'PUT', `/bots/${first.id}/profile`, { published: true })
    expect((await landing()).names).toEqual(['First of Ann'])
  })

  it('answers 404 for a bot that is not there, is deleted, or never made a profile, and for a path that is no id', async () => {
    const bare = botSchema.parse(
      (await call(ANN, 'POST', '/bots', { name: 'No profile', configuration: { ...owner, tags: [] } })).body
    )
    const gone = await published(ANN, 'Gone')
    await database.bot.update({ where: { id: gone.id }, data: { deletedAt: new Date() } })

    for (const id of [NONE, bare.id, gone.id, 'not-an-id']) {
      expect((await call(MANAGER, 'PUT', `/admin/bots-library/${id}/block`, { reason: 'x' })).status).toBe(404)
      expect((await call(MANAGER, 'DELETE', `/admin/bots-library/${id}/block`)).status).toBe(404)
      expect((await call(MANAGER, 'PUT', `/admin/bots-library/${id}/promotion`, { order: 1 })).status).toBe(404)
    }
    expect(await database.auditEntry.count({ where: { action: { startsWith: 'bots_library.' } } })).toBe(0)
  })

  it('takes the right to publish from a user: all their public bots are hidden at once, the switch is refused, and they are told', async () => {
    const first = await published(ANN, 'First news')
    const second = await published(ANN, 'Second news')
    const other = await published(BOB, 'News of Bob')
    const path = `/admin/users/${ANN.id}/publish-right`

    expect(code(await call(VIEWER, 'PUT', path, { reason: 'Abuse' }))).toBe('permission_missing')
    expect(code(await call(OTHER_ADMIN, 'PUT', path, { reason: 'Abuse' }))).toBe('permission_missing')
    expect((await call(MANAGER, 'PUT', path, {})).status).toBe(400)
    expect((await call(MANAGER, 'PUT', `/admin/users/${NONE}/publish-right`, { reason: 'Abuse' })).status).toBe(404)
    expect((await call(MANAGER, 'PUT', '/admin/users/not-an-id/publish-right', { reason: 'Abuse' })).status).toBe(404)
    expect(await publicStatus(first)).toBe(200)

    const taken = publishRightSchema.parse((await call(MANAGER, 'PUT', path, { reason: 'Abuse' })).body)

    expect(taken).toEqual({ mayPublish: false, reason: 'Abuse', publishedBots: 2 })
    expect([await publicStatus(first), await publicStatus(second), await publicStatus(other)]).toEqual([404, 404, 200])
    expect(await publicNames()).toEqual(['News of Bob'])
    expect(await call(ANN, 'PUT', `/bots/${first.id}/profile`, { published: false })).toMatchObject({ status: 200 })
    expect(await call(ANN, 'PUT', `/bots/${first.id}/profile`, { published: true })).toMatchObject({
      status: 403,
      body: { code: API_ERROR_CODE.PublishRefused }
    })
    expect(botProfileSchema.parse((await call(ANN, 'GET', `/bots/${second.id}/profile`)).body)).toMatchObject({
      mayPublish: false,
      mayPublishReason: 'Abuse',
      public: false,
      blockedBy: 'user-may-not-publish'
    })
    expect(await told(ANN)).toEqual([
      expect.objectContaining({ kind: 'account.publish_right_taken', params: { reason: 'Abuse' } })
    ])
    expect(await audited('user.publish_right_take')).toEqual([{ targetId: ANN.id, change: { reason: 'Abuse' } }])
    expect(adminUserDetailSchema.parse((await call(OWNER, 'GET', `/admin/users/${ANN.id}`)).body).publishRight).toEqual(
      {
        mayPublish: false,
        reason: 'Abuse',
        publishedBots: 1
      }
    )
    expect((await listed({ show: 'hidden' })).bots.map(({ botId, hiddenBy }) => ({ botId, hiddenBy }))).toEqual([
      { botId: second.id, hiddenBy: 'user-may-not-publish' }
    ])
    // Taken already: nobody is told again
    await call(MANAGER, 'PUT', path, { reason: 'Again' })
    expect(await told(ANN)).toHaveLength(1)
    expect(await audited('user.publish_right_take')).toEqual([
      { targetId: ANN.id, change: { reason: 'Abuse' } },
      { targetId: ANN.id, change: { unchanged: true } }
    ])
  })

  it('gives the right back: the bots that were published return, and the user is told', async () => {
    const bot = await published(ANN, 'News of Ann')
    const path = `/admin/users/${ANN.id}/publish-right`
    await call(MANAGER, 'PUT', path, { reason: 'Abuse' })

    expect(code(await call(VIEWER, 'DELETE', path))).toBe('permission_missing')
    const given = publishRightSchema.parse((await call(MANAGER, 'DELETE', path)).body)

    expect(given).toEqual({ mayPublish: true, reason: null, publishedBots: 1 })
    expect(await publicStatus(bot)).toBe(200)
    expect((await told(ANN)).map(({ kind }) => kind).sort()).toEqual([
      'account.publish_right_given',
      'account.publish_right_taken'
    ])
    expect(await audited('user.publish_right_give')).toEqual([{ targetId: ANN.id, change: {} }])
    expect((await call(MANAGER, 'DELETE', `/admin/users/${NONE}/publish-right`)).status).toBe(404)
  })
})
