import { readFileSync } from 'node:fs'
import type { INestApplication } from '@nestjs/common'
import {
  adminBotsLibraryListSchema,
  adminLibraryBotSchema,
  apiErrorSchema,
  botProfileSchema,
  botSchema,
  libraryPageSchema,
  notificationListSchema,
  PERMISSION,
  publicBotSchema,
  reviewDecisionSchema,
  reviewSettingsSchema,
  roleSchema,
  userTagListSchema,
  userTagSchema,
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

// The review before a bot is in the bots library (task 25.10), through the API: its settings and the permission of each route, the entry of each
// act and change in the audit log, what the public sees of a bot that waits, and the notices that its user and the admins get.

const owner = JSON.parse(
  readFileSync(
    new URL('../../../../packages/contracts/test/fixtures/owner-configuration.json', import.meta.url),
    'utf8'
  )
) as Record<string, unknown>
const NONE = '00000000-0000-4000-8000-00000000ffff'

describe("the API's review before the bots library", () => {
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

  /** A bot of a user that the user asks to publish to the library: it is public at once, or waits for a review. */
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
  const publicDescription = async (bot: Bot): Promise<string> =>
    publicBotSchema.parse((await call(null, 'GET', `/bots-library/bots/${bot.id}`)).body).description
  /** The press of "Update in the library" (I-199). */
  const updateInLibrary = async (user: SignedInUser, bot: Bot): Promise<void> => {
    expect((await call(user, 'POST', `/bots/${bot.id}/profile/snapshot`)).status).toBe(200)
  }

  async function roleOf(name: string, user: SignedInUser, permissions: string[]): Promise<void> {
    const role = roleSchema.parse((await call(OWNER, 'POST', '/admin/roles', { name, permissions })).body)
    expect((await call(OWNER, 'PUT', `/admin/admins/${user.id}/roles/${role.id}`)).status).toBe(200)
  }

  beforeAll(async () => {
    const test = await createTestDatabase('api_bots_library_review')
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

  const publicNames = async (): Promise<string[]> =>
    libraryPageSchema
      .parse((await call(null, 'POST', '/bots-library/search', { text: '', tags: [], order: 'newest', page: 1 })).body)
      .cards.map(({ name }) => name)
  const settingsPath = '/admin/bots-library/review-settings'
  /** Saves the settings as a page that has just read them does: against the `updatedAt` that stands. */
  const putSettings = async (user: SignedInUser, body: Record<string, unknown>): ReturnType<typeof call> => {
    const read = reviewSettingsSchema.parse((await call(user, 'GET', settingsPath)).body)
    return call(user, 'PUT', settingsPath, { basedOn: read.updatedAt, ...body })
  }
  /** What an admin reads of a bot, which a decision says back: the snapshot, and when the last decision was made. */
  const readOf = async (id: string): Promise<{ snapshotId: string | null; decidedAt: string | null }> => {
    const found = (await listed({ search: id })).bots.find(({ botId }) => botId === id)
    return { snapshotId: found?.snapshotId ?? null, decidedAt: found?.review.decidedAt ?? null }
  }
  /** Approves as an admin who read the bot a moment ago would. */
  const approving = async (user: SignedInUser, id: string): ReturnType<typeof call> =>
    call(user, 'POST', `/admin/bots-library/${id}/approve`, await readOf(id))
  const rejecting = async (user: SignedInUser, id: string, reason: string): ReturnType<typeof call> =>
    call(user, 'POST', `/admin/bots-library/${id}/reject`, { reason, ...(await readOf(id)) })
  const profileOf = async (user: SignedInUser, bot: Bot): Promise<ReturnType<typeof botProfileSchema.parse>> =>
    botProfileSchema.parse((await call(user, 'GET', `/bots/${bot.id}/profile`)).body)
  const tagged = async (title: string): Promise<string> =>
    userTagSchema.parse((await call(OWNER, 'POST', '/admin/user-tags', { title, colour: 'teal' })).body).id

  beforeEach(async () => {
    await database.botReviewRule.deleteMany()
    await database.botReviewSettings.deleteMany()
    await database.userTagAssignment.deleteMany()
    await database.userTag.deleteMany()
    await database.auditEntry.deleteMany({ where: { action: { startsWith: 'user_tag.' } } })
  })

  it('is off by default: a bot is public as soon as its user publishes it, and nobody is asked', async () => {
    const settings = reviewSettingsSchema.parse((await call(VIEWER, 'GET', settingsPath)).body)
    expect(settings).toMatchObject({
      unpaid: false,
      unpaidUpdates: false,
      paid: false,
      paidUpdates: false,
      rules: [],
      availableTags: [],
      updatedAt: null
    })

    const bot = await published(ANN, 'News of Ann')

    expect(await profileOf(ANN, bot)).toMatchObject({ review: 'none', public: true, reviewRequired: false })
    expect(await publicStatus(bot)).toBe(200)
    expect((await told(OWNER)).filter(({ kind }) => kind === 'admin.bot_awaits_library_review')).toEqual([])
  })

  it('is read by either permission of the page and set by the one that manages, and every change is in the audit log with what is set', async () => {
    const vip = await tagged('VIP')
    const settings = {
      unpaid: true,
      unpaidUpdates: false,
      paid: false,
      paidUpdates: false,
      rules: [{ tagIds: [vip], review: false, reviewUpdates: false }]
    }

    expect((await call(null, 'GET', settingsPath)).status).toBe(401)
    expect((await call(ANN, 'GET', settingsPath)).status).toBe(403)
    expect(code(await call(OTHER_ADMIN, 'GET', settingsPath))).toBe('permission_missing')
    expect((await call(ONLY_MANAGE, 'GET', settingsPath)).status).toBe(200)
    expect(code(await call(VIEWER, 'PUT', settingsPath, { basedOn: null, ...settings }))).toBe('permission_missing')
    expect((await audited('bots_library.review_rules')).length).toBe(0)

    const saved = reviewSettingsSchema.parse((await putSettings(MANAGER, settings)).body)

    expect(saved).toMatchObject({
      unpaid: true,
      paid: false,
      rules: [{ review: false, reviewUpdates: false, tags: [{ id: vip, title: 'VIP' }] }]
    })
    expect(saved.availableTags.map(({ title }) => title)).toEqual(['VIP'])
    expect(await audited('bots_library.review_rules')).toEqual([
      {
        targetId: null,
        change: {
          unpaid: true,
          unpaidUpdates: false,
          paid: false,
          paidUpdates: false,
          rules: [{ review: false, reviewUpdates: false, tags: ['VIP'] }]
        }
      }
    ])
    // A rule with no tag would fit everyone, and a tag that is not there cannot be named
    expect(
      (
        await putSettings(MANAGER, {
          unpaid: false,
          unpaidUpdates: false,
          paid: false,
          paidUpdates: false,
          rules: [{ tagIds: [], review: true, reviewUpdates: false }]
        })
      ).status
    ).toBe(400)
    expect(
      code(
        await putSettings(MANAGER, {
          unpaid: false,
          unpaidUpdates: false,
          paid: false,
          paidUpdates: false,
          rules: [{ tagIds: [NONE], review: true, reviewUpdates: false }]
        })
      )
    ).toBe('review_rule_tag_missing')
    expect((await putSettings(MANAGER, { unpaid: 'yes' })).status).toBe(400)
    expect(reviewSettingsSchema.parse((await call(MANAGER, 'GET', settingsPath)).body)).toMatchObject({ unpaid: true })
  })

  it('makes a bot wait where the value for the plan is on: it is found by no public page, the admins are told, and the user reads that it waits', async () => {
    await putSettings(MANAGER, { unpaid: true, unpaidUpdates: false, paid: false, paidUpdates: false, rules: [] })

    const bot = await published(ANN, 'News of Ann')

    expect(await profileOf(ANN, bot)).toMatchObject({
      published: true,
      review: 'waiting',
      public: false,
      reviewRequired: true
    })
    expect(await publicStatus(bot)).toBe(404)
    expect(await publicNames()).toEqual([])
    expect((await call(null, 'GET', `/bots-library/bots/${bot.id}/runs`)).status).toBe(404)
    const awaiting = (await told(MANAGER)).filter(({ kind }) => kind === 'admin.bot_awaits_library_review')
    expect(awaiting).toMatchObject([{ params: { botId: bot.id, botName: 'News of Ann' } }])
    expect((await told(VIEWER)).filter(({ kind }) => kind === 'admin.bot_awaits_library_review')).toEqual([])

    const { bots, statistics } = await listed({ show: 'waiting' })
    expect(statistics).toMatchObject({ waiting: 1, public: 0 })
    expect(bots).toMatchObject([
      { botId: bot.id, state: 'hidden', hiddenBy: 'review', review: { state: 'waiting', basis: 'unpaid' } }
    ])
    // The admin reads it as everyone would, and no one else does
    expect(
      publicBotSchema.parse((await call(VIEWER, 'GET', `/admin/bots-library/${bot.id}/preview`)).body)
    ).toMatchObject({ id: bot.id })
    expect((await call(ANN, 'GET', `/admin/bots-library/${bot.id}/preview`)).status).toBe(403)
    expect((await call(VIEWER, 'GET', `/admin/bots-library/${NONE}/preview`)).status).toBe(404)
  })

  it('is approved by an admin who manages: the bot is public at once, its user is told, and the act is in the audit log', async () => {
    await putSettings(MANAGER, { unpaid: true, unpaidUpdates: false, paid: false, paidUpdates: false, rules: [] })
    const bot = await published(ANN, 'News of Ann')
    const path = `/admin/bots-library/${bot.id}/approve`

    expect(code(await call(VIEWER, 'POST', path, await readOf(bot.id)))).toBe('permission_missing')
    expect(await publicStatus(bot)).toBe(404)
    const approved = adminLibraryBotSchema.parse((await approving(MANAGER, bot.id)).body)

    expect(approved).toMatchObject({ state: 'public', review: { state: 'approved' } })
    expect(await publicStatus(bot)).toBe(200)
    expect(await publicNames()).toEqual(['News of Ann'])
    expect((await told(ANN)).map(({ kind }) => kind)).toEqual(['bot.library_approved'])
    expect(await audited('bots_library.approve')).toEqual([
      { targetId: bot.id, change: { name: 'News of Ann', review: 'approved', basis: 'unpaid' } }
    ])
    // A repeat changes nothing and tells no one
    expect((await approving(MANAGER, bot.id)).status).toBe(200)
    expect((await told(ANN)).length).toBe(1)
    expect((await approving(MANAGER, NONE)).status).toBe(404)
  })

  it('is rejected with a reason that its user reads and may answer by asking again, and an approved bot is blocked and not rejected', async () => {
    await putSettings(MANAGER, { unpaid: true, unpaidUpdates: false, paid: false, paidUpdates: false, rules: [] })
    const bot = await published(BOB, 'News of Bob')
    const path = `/admin/bots-library/${bot.id}/reject`

    expect((await call(MANAGER, 'POST', path, { reason: '  ', ...(await readOf(bot.id)) })).status).toBe(400)
    expect(code(await rejecting(VIEWER, bot.id, 'No'))).toBe('permission_missing')
    const rejected = adminLibraryBotSchema.parse((await rejecting(MANAGER, bot.id, 'Not about news')).body)

    expect(rejected.review).toMatchObject({ state: 'rejected', reason: 'Not about news' })
    expect(await publicStatus(bot)).toBe(404)
    expect(await profileOf(BOB, bot)).toMatchObject({
      review: 'rejected',
      reviewReason: 'Not about news',
      public: false
    })
    expect(await told(BOB)).toMatchObject([
      { kind: 'bot.library_rejected', params: { botName: 'News of Bob', reason: 'Not about news' } }
    ])
    expect(await audited('bots_library.reject')).toEqual([
      { targetId: bot.id, change: { name: 'News of Bob', review: 'rejected', reason: 'Not about news' } }
    ])

    // The user changes the bot and asks again, now that the review is off for them
    await putSettings(MANAGER, { unpaid: false, unpaidUpdates: false, paid: false, paidUpdates: false, rules: [] })
    expect((await call(BOB, 'PUT', `/bots/${bot.id}/profile`, { published: true })).status).toBe(200)
    expect(await profileOf(BOB, bot)).toMatchObject({ review: 'none', public: true })

    await putSettings(MANAGER, { unpaid: true, unpaidUpdates: false, paid: false, paidUpdates: false, rules: [] })
    const other = await published(ANN, 'News of Ann')
    await approving(MANAGER, other.id)
    expect(code(await rejecting(MANAGER, other.id, 'Late'))).toBe('review_not_waiting')
    expect(code(await approving(MANAGER, bot.id))).toBe('review_not_waiting')
  })

  it('lets the user take the request back, and a bot that was taken out waits again when it is published again, as an update', async () => {
    // A publishing of a bot that was public before counts as an update, which has its own value (I-199)
    await putSettings(MANAGER, { unpaid: true, unpaidUpdates: true, paid: false, paidUpdates: false, rules: [] })
    const bot = await published(ANN, 'News of Ann')
    await approving(MANAGER, bot.id)

    expect((await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { published: false })).status).toBe(200)
    expect(await profileOf(ANN, bot)).toMatchObject({ published: false, review: 'none' })
    expect(await publicStatus(bot)).toBe(404)
    expect((await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { published: true })).status).toBe(200)
    expect(await profileOf(ANN, bot)).toMatchObject({ published: true, review: 'waiting', public: false })
  })

  it('tells an admin which value holds for a user and by which rule, to the permission of the page and no other', async () => {
    const vip = await tagged('VIP')
    await call(OWNER, 'PUT', `/admin/users/${BOB.id}/tags/${vip}`)
    await putSettings(MANAGER, {
      unpaid: true,
      unpaidUpdates: false,
      paid: false,
      paidUpdates: false,
      rules: [{ tagIds: [vip], review: false, reviewUpdates: false }]
    })
    const path = (id: string): string => `/admin/users/${id}/bots-library-review`

    const free = reviewDecisionSchema.parse((await call(VIEWER, 'GET', path(BOB.id))).body)
    const plain = reviewDecisionSchema.parse((await call(VIEWER, 'GET', path(ANN.id))).body)

    expect(free).toMatchObject({
      review: false,
      basis: 'tags',
      paidPlan: false,
      rule: { review: false, reviewUpdates: false, tags: [{ title: 'VIP' }] }
    })
    expect(free.tags.map(({ title }) => title)).toEqual(['VIP'])
    expect(plain).toMatchObject({ review: true, basis: 'unpaid', rule: null, tags: [] })
    expect(code(await call(OTHER_ADMIN, 'GET', path(ANN.id)))).toBe('permission_missing')
    expect((await call(VIEWER, 'GET', path(NONE))).status).toBe(404)
  })

  it('keeps a tag that a rule names: it cannot be deleted until the rule lets it go, and the list of the tags says where it stands', async () => {
    const vip = await tagged('VIP')
    await putSettings(MANAGER, {
      unpaid: false,
      unpaidUpdates: false,
      paid: false,
      paidUpdates: false,
      rules: [{ tagIds: [vip], review: true, reviewUpdates: false }]
    })

    const refused = await call(OWNER, 'DELETE', `/admin/user-tags/${vip}`)

    expect(refused.status).toBe(409)
    expect(code(refused)).toBe('user_tag_in_use')
    expect(userTagListSchema.parse((await call(OWNER, 'GET', '/admin/user-tags')).body).tags).toMatchObject([
      { id: vip, reviewRules: 1 }
    ])
    expect(await audited('user_tag.delete')).toEqual([])

    await putSettings(MANAGER, { unpaid: false, unpaidUpdates: false, paid: false, paidUpdates: false, rules: [] })
    expect((await call(OWNER, 'DELETE', `/admin/user-tags/${vip}`)).status).toBe(200)
  })

  it('lists the approved bots that were changed since, and marks them looked at again when an admin approves them once more', async () => {
    await putSettings(MANAGER, { unpaid: true, unpaidUpdates: false, paid: false, paidUpdates: false, rules: [] })
    const bot = await published(ANN, 'News of Ann')
    await approving(MANAGER, bot.id)
    expect((await listed({ show: 'changed' })).bots).toEqual([])

    expect((await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { description: 'A longer description' })).status).toBe(
      200
    )
    // A change of the profile is the bot's own until its user updates the bot in the library
    expect((await listed({ show: 'changed' })).bots).toEqual([])
    expect(await publicDescription(bot)).toBe('')
    await updateInLibrary(ANN, bot)

    const { bots, statistics } = await listed({ show: 'changed' })
    expect(bots).toMatchObject([
      { botId: bot.id, state: 'public', review: { state: 'approved', changedSinceApproval: true } }
    ])
    expect(statistics.changed).toBe(1)
    expect(await publicStatus(bot)).toBe(200)
    expect(await publicDescription(bot)).toBe('A longer description')
    await approving(MANAGER, bot.id)
    expect((await listed({ show: 'changed' })).bots).toEqual([])
    expect((await told(ANN)).filter(({ kind }) => kind === 'bot.library_approved').length).toBe(1)
  })

  it('does not approve a bot that its user changed after the admin read it, and does not overwrite settings that another admin saved since', async () => {
    await putSettings(MANAGER, { unpaid: true, unpaidUpdates: false, paid: false, paidUpdates: false, rules: [] })
    const bot = await published(ANN, 'News of Ann')
    const read = adminLibraryBotSchema.parse(
      (await listed({ show: 'waiting' })).bots.find(({ botId }) => botId === bot.id)
    )
    expect(
      (await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { description: 'Written after the admin read it' })).status
    ).toBe(200)
    await new Promise((resolve) => setTimeout(resolve, 20))
    // The first publishing waits, and one snapshot waits at a time (I-211): the user takes it back and asks again, which is another snapshot
    expect((await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { published: false })).status).toBe(200)
    expect((await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { published: true })).status).toBe(200)

    const refused = await call(MANAGER, 'POST', `/admin/bots-library/${bot.id}/approve`, {
      snapshotId: read.snapshotId,
      decidedAt: read.review.decidedAt
    })

    expect(refused.status).toBe(409)
    expect(code(refused)).toBe('review_stale')
    expect(await publicStatus(bot)).toBe(404)
    expect(await audited('bots_library.approve')).toEqual([])
    expect((await call(MANAGER, 'POST', `/admin/bots-library/${bot.id}/approve`, {})).status).toBe(400)

    const stale = await call(MANAGER, 'PUT', settingsPath, {
      basedOn: null,
      unpaid: false,
      unpaidUpdates: false,
      paid: false,
      paidUpdates: false,
      rules: []
    })
    expect(code(stale)).toBe('review_settings_stale')
    expect(reviewSettingsSchema.parse((await call(MANAGER, 'GET', settingsPath)).body)).toMatchObject({ unpaid: true })
  })

  it('logs a look at an approved bot that changed as such, and tells its user nothing', async () => {
    await putSettings(MANAGER, { unpaid: true, unpaidUpdates: false, paid: false, paidUpdates: false, rules: [] })
    const bot = await published(ANN, 'News of Ann')
    await approving(MANAGER, bot.id)
    await new Promise((resolve) => setTimeout(resolve, 20))
    await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { description: 'A new description' })
    await updateInLibrary(ANN, bot)
    await new Promise((resolve) => setTimeout(resolve, 20))

    expect((await approving(MANAGER, bot.id)).status).toBe(200)

    const entries = await audited('bots_library.approve')
    expect(entries.map(({ change }) => change)).toEqual([
      { name: 'News of Ann', review: 'approved', basis: 'unpaid' },
      { name: 'News of Ann', review: 'approved', basis: 'unpaid', looked: true }
    ])
    expect((await told(ANN)).filter(({ kind }) => kind === 'bot.library_approved')).toHaveLength(1)
  })

  it('marks a promoted bot that no review asked for when its user updates it, tells the admins of the places and no one else once, and "I looked again" clears it (I-208)', async () => {
    const bot = await published(ANN, 'News of Ann')
    expect((await call(MANAGER, 'PUT', `/admin/bots-library/${bot.id}/promotion`, { order: 1 })).status).toBe(200)
    const placed = (user: SignedInUser): Promise<{ kind: string; params: Record<string, unknown> }[]> =>
      told(user).then((all) => all.filter(({ kind }) => kind === 'admin.placed_bot_changed'))
    expect((await listed({ show: 'changed' })).bots).toEqual([])
    await new Promise((resolve) => setTimeout(resolve, 20))

    await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { description: 'A new description' })
    await updateInLibrary(ANN, bot)
    await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { description: 'Another description' })
    await updateInLibrary(ANN, bot)

    const { bots, statistics } = await listed({ show: 'changed' })
    expect(bots).toMatchObject([{ botId: bot.id, review: { state: 'none', changedSinceApproval: true } }])
    expect(statistics.changed).toBe(1)
    // The admins who manage the library are told once, naming the bot; the viewer, the owner of the bot and the other users are not
    expect(await placed(MANAGER)).toMatchObject([{ params: { botId: bot.id, botName: 'News of Ann' } }])
    expect(await placed(VIEWER)).toEqual([])
    expect(await placed(ANN)).toEqual([])
    expect((await told(ANN)).map(({ kind }) => kind)).not.toContain('admin.placed_bot_changed')

    await new Promise((resolve) => setTimeout(resolve, 20))
    expect((await approving(MANAGER, bot.id)).status).toBe(200)
    expect((await listed({ show: 'changed' })).bots).toEqual([])
    expect((await told(ANN)).filter(({ kind }) => kind === 'bot.library_approved')).toEqual([])
  })
})
