import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type { INestApplication } from '@nestjs/common'
import {
  adminUserDetailSchema,
  adminUserLimitsSchema,
  limitPresetListSchema,
  limitPresetSchema,
  adminUserListSchema,
  dataExportSchema,
  userTagListSchema,
  userTagSchema,
  userTagsOfUserSchema,
  apiErrorSchema,
  botListSchema,
  PERMISSION,
  roleSchema,
  usageSchema
} from '@quaerentor/contracts'
import { runsQueue } from '@quaerentor/contracts'
import { ACCESS_CONTROL, type AccessControl } from '@quaerentor/modules/access'
import type { Database } from '@quaerentor/modules/database'
import { InMemoryJobQueue } from '@quaerentor/modules/queue'
import { RUNS, type Runs } from '@quaerentor/modules/runs'
import { createApp } from '../../src/create-app.js'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { testServices } from '../support/services.js'
import { signedIn, signedInWithSecondFactor, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { createTestDatabase } from './support/test-database.js'

const owner = JSON.parse(
  readFileSync(
    new URL('../../../../packages/contracts/test/fixtures/owner-configuration.json', import.meta.url),
    'utf8'
  )
) as { topics: { id: string; fixedItems?: unknown[] }[]; include: { topicId: string }[] } & Record<string, unknown>
const ids = ['armed-forces', 'mobilisation']
const freeConfiguration = {
  ...owner,
  topics: owner.topics.filter((topic) => ids.includes(topic.id)).map((topic) => ({ ...topic, fixedItems: [] })),
  include: owner.include.filter((words) => ids.includes(words.topicId)),
  retention: { enabled: true, days: 14 }
}
const NONE = '00000000-0000-4000-8000-00000000ffff'

describe("the API's users of the admin area", () => {
  let app: INestApplication
  let url: string
  let database: Database
  const queue = new InMemoryJobQueue()
  let drop: () => Promise<void>
  let OWNER: SignedInUser
  let VIEWER: SignedInUser
  let ANN: SignedInUser
  let BOB: SignedInUser
  let annPassword: string
  const cognito = new CognitoStub()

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
  const none = {
    bots: null,
    topicsPerBot: null,
    runsPer24Hours: null,
    fixedItemsPerBot: null,
    retentionDays: null,
    dataRequestTestsPerDay: null,
    sentenceLength: null,
    guestsPerBot: null
  }
  const search = async (as: SignedInUser, body: unknown): ReturnType<typeof call> =>
    call(as, 'POST', '/admin/users/search', body)

  beforeAll(async () => {
    const test = await createTestDatabase('api_admin_users')
    database = test.database
    drop = test.drop
    await cognito.start()
    app = await createApp({ logger: false }, testServices({ database, identity: stubIdentity(cognito), queue }))
    await app.listen(0)
    url = await app.getUrl()
    OWNER = await signedInWithSecondFactor(url, cognito, 'owner@example.com')
    VIEWER = await signedInWithSecondFactor(url, cognito, 'viewer@example.com')
    expect((await app.get<AccessControl>(ACCESS_CONTROL).firstSuperAdmin('owner@example.com')).ok).toBe(true)
    const role = roleSchema.parse(
      (await call(OWNER, 'POST', '/admin/roles', { name: 'viewers', permissions: [PERMISSION.UsersView] })).body
    )
    expect((await call(OWNER, 'PUT', `/admin/admins/${VIEWER.id}/roles/${role.id}`)).status).toBe(200)
    annPassword = cognito.add({ email: 'ann@example.com' }).password
    const signedAnn = await fetch(`${url}/api/session`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'ann@example.com', password: annPassword })
    })
    ANN = {
      id: ((await signedAnn.json()) as { id: string }).id,
      cookie: (signedAnn.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
    }
    BOB = await signedIn(url, cognito, 'bob@example.com')
    expect((await call(ANN, 'POST', '/bots', { name: 'News', configuration: freeConfiguration })).status).toBe(200)
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('lists the users with a search by part of an email, and answers a user with their bots and limits', async () => {
    const all = adminUserListSchema.parse((await search(OWNER, {})).body)
    expect(all.users.map(({ email }) => email)).toEqual(
      expect.arrayContaining(['ann@example.com', 'bob@example.com', 'owner@example.com'])
    )
    expect(all.users.find(({ id }) => id === OWNER.id)?.admin).toBe(true)
    expect(all.next).toBeNull()

    const found = adminUserListSchema.parse((await search(VIEWER, { search: 'ANN@' })).body)
    expect(found.users).toMatchObject([{ id: ANN.id, access: 'active', plan: 'free', admin: false }])
    expect(adminUserListSchema.parse((await search(VIEWER, { search: ANN.id })).body).users).toHaveLength(1)
    expect((await search(VIEWER, { search: 'no one at all' })).body).toEqual({ users: [], next: null })

    const page = adminUserDetailSchema.parse((await call(VIEWER, 'GET', `/admin/users/${ANN.id}`)).body)
    expect(page.user.id).toBe(ANN.id)
    expect(page.bots).toMatchObject([{ name: 'News', state: 'active' }])
    expect(page.limits.usage).toMatchObject({ plan: 'free', botsUsed: 1, limits: { bots: 1 } })
    expect(page.limits.override).toEqual(none)
    expect(page.legalAcceptances).toEqual([])
    expect((await call(VIEWER, 'GET', `/admin/users/${NONE}`)).status).toBe(404)
    expect((await call(VIEWER, 'GET', '/admin/users/not-an-id')).status).toBe(404)
    expect((await search(VIEWER, { search: 'x', after: { createdAt: 'yesterday', id: 'x' } })).status).toBe(400)
  })

  it('shows which version of each legal page a user accepted, and when, to users.view alone', async () => {
    const later = new Date('2026-12-22T09:00:00.000Z')
    const earlier = new Date('2026-12-01T09:00:00.000Z')
    await database.legalAcceptance.createMany({
      data: [
        {
          id: randomUUID(),
          email: 'ann@example.com',
          userId: ANN.id,
          document: 'privacy',
          version: '2026-12-22',
          acceptedAt: later
        },
        {
          id: randomUUID(),
          email: 'ann@example.com',
          userId: ANN.id,
          document: 'terms',
          version: '2026-12-01',
          acceptedAt: earlier
        },
        {
          id: randomUUID(),
          email: 'bob@example.com',
          userId: BOB.id,
          document: 'terms',
          version: '2026-12-22',
          acceptedAt: later
        }
      ]
    })

    const page = adminUserDetailSchema.parse((await call(VIEWER, 'GET', `/admin/users/${ANN.id}`)).body)
    expect(page.legalAcceptances).toEqual([
      { document: 'terms', version: '2026-12-01', acceptedAt: earlier.toISOString() },
      { document: 'privacy', version: '2026-12-22', acceptedAt: later.toISOString() }
    ])
    // Without the permission to read a user, and without a session, the page is refused
    expect((await call(BOB, 'GET', `/admin/users/${ANN.id}`)).status).toBe(403)
    expect((await call(null, 'GET', `/admin/users/${ANN.id}`)).status).toBe(401)
    await database.legalAcceptance.deleteMany({ where: { userId: { in: [ANN.id, BOB.id] } } })
  })

  it('lets a permission through to its own routes only', async () => {
    expect((await call(VIEWER, 'PUT', `/admin/users/${BOB.id}/block`)).status).toBe(403)
    expect(code(await call(VIEWER, 'PUT', `/admin/users/${BOB.id}/limits`, none))).toBe('permission_missing')
    expect((await call(BOB, 'POST', '/admin/users/search', {})).status).toBe(403)
    expect((await call(null, 'POST', '/admin/users/search', {})).status).toBe(401)
    expect((await call(OWNER, 'PUT', `/admin/users/${BOB.id}/limits`, { ...none, bots: -1 })).status).toBe(400)
  })

  it('raises a limit, and the user sees it in their cabinet; an empty override is the plan again', async () => {
    const raised = adminUserLimitsSchema.parse(
      (await call(OWNER, 'PUT', `/admin/users/${ANN.id}/limits`, { ...none, bots: 7, runsPer24Hours: 40 })).body
    )
    expect(raised.override).toEqual({ ...none, bots: 7, runsPer24Hours: 40 })
    expect(raised.usage.limits).toMatchObject({ bots: 7, runsPer24Hours: 40, topicsPerBot: 2 })
    expect(usageSchema.parse((await call(ANN, 'GET', '/account/limits')).body).limits).toMatchObject({
      bots: 7,
      runsPer24Hours: 40
    })

    expect((await call(OWNER, 'PUT', `/admin/users/${ANN.id}/limits`, none)).status).toBe(200)
    expect(usageSchema.parse((await call(ANN, 'GET', '/account/limits')).body).limits.bots).toBe(1)
    expect((await call(OWNER, 'PUT', `/admin/users/${NONE}/limits`, none)).status).toBe(404)
  })

  it('makes any limit unlimited, which the user sees in their cabinet, keeps in the audit log and has taken back by the next save', async () => {
    const path = `/admin/users/${ANN.id}/limits`
    const unlimited = adminUserLimitsSchema.parse(
      (
        await call(OWNER, 'PUT', path, {
          ...none,
          bots: 'unlimited',
          runsPer24Hours: 'unlimited',
          dataRequestTestsPerDay: 'unlimited'
        })
      ).body
    )

    expect(unlimited.override).toMatchObject({ bots: 'unlimited', runsPer24Hours: 'unlimited', topicsPerBot: null })
    expect(unlimited.usage).toMatchObject({ runsLeft: 'unlimited', limits: { bots: 'unlimited', topicsPerBot: 2 } })
    expect(usageSchema.parse((await call(ANN, 'GET', '/account/limits')).body)).toMatchObject({
      runsLeft: 'unlimited',
      limits: { bots: 'unlimited', runsPer24Hours: 'unlimited', dataRequestTestsPerDay: 'unlimited' }
    })
    const entry = await database.auditEntry.findFirstOrThrow({
      where: { targetId: ANN.id, action: 'user.limits' },
      orderBy: { at: 'desc' }
    })
    expect(entry.change).toMatchObject({ bots: 'unlimited', dataRequestTestsPerDay: 'unlimited' })

    // Any other word is refused, and the next save takes the unlimited back
    expect((await call(OWNER, 'PUT', path, { ...none, bots: 'plenty' })).status).toBe(400)
    expect((await call(OWNER, 'PUT', path, { ...none, bots: 2 })).status).toBe(200)
    expect(usageSchema.parse((await call(ANN, 'GET', '/account/limits')).body).limits.bots).toBe(2)
    expect((await call(OWNER, 'PUT', path, none)).status).toBe(200)
  })

  it('keeps presets of limits for users.limits alone, applies one by copying what it names, and tells the user and the log', async () => {
    const preset = {
      name: 'Pilot',
      limits: { ...none, bots: 4, retentionDays: 'unlimited' }
    }
    expect(code(await call(VIEWER, 'GET', '/admin/limit-presets'))).toBe('permission_missing')
    expect(code(await call(VIEWER, 'POST', '/admin/limit-presets', preset))).toBe('permission_missing')
    expect((await call(OWNER, 'POST', '/admin/limit-presets', { name: 'Empty', limits: none })).status).toBe(400)
    const made = limitPresetSchema.parse((await call(OWNER, 'POST', '/admin/limit-presets', preset)).body)
    expect(code(await call(OWNER, 'POST', '/admin/limit-presets', preset))).toBe('limit_preset_name_taken')
    expect(limitPresetListSchema.parse((await call(OWNER, 'GET', '/admin/limit-presets')).body).presets).toEqual([made])

    // The user had raised the runs by hand: the preset names the bots and the retention, so the runs stay as they were
    const path = `/admin/users/${ANN.id}/limits`
    await call(OWNER, 'PUT', path, { ...none, runsPer24Hours: 9 })
    expect(code(await call(VIEWER, 'POST', `${path}/apply-preset`, { presetId: made.id }))).toBe('permission_missing')
    expect((await call(OWNER, 'POST', `${path}/apply-preset`, { presetId: NONE })).status).toBe(404)
    const applied = adminUserLimitsSchema.parse(
      (await call(OWNER, 'POST', `${path}/apply-preset`, { presetId: made.id })).body
    )
    expect(applied.override).toEqual({ ...none, runsPer24Hours: 9, bots: 4, retentionDays: 'unlimited' })
    expect(usageSchema.parse((await call(ANN, 'GET', '/account/limits')).body).limits).toMatchObject({
      bots: 4,
      runsPer24Hours: 9,
      retentionDays: 'unlimited'
    })
    expect((await call(OWNER, 'POST', `/admin/users/${NONE}/limits/apply-preset`, { presetId: made.id })).status).toBe(
      404
    )

    // A change or a deletion of the preset changes no user
    const changed = limitPresetSchema.parse(
      (await call(OWNER, 'PUT', `/admin/limit-presets/${made.id}`, { ...preset, limits: { ...none, bots: 99 } })).body
    )
    expect(changed.limits.bots).toBe(99)
    expect((await call(OWNER, 'DELETE', `/admin/limit-presets/${made.id}`)).body).toEqual({ deleted: true })
    expect((await call(OWNER, 'DELETE', `/admin/limit-presets/${made.id}`)).status).toBe(404)
    expect(usageSchema.parse((await call(ANN, 'GET', '/account/limits')).body).limits.bots).toBe(4)

    const entries = await database.auditEntry.findMany({
      where: {
        action: { in: ['limit_preset.create', 'limit_preset.update', 'limit_preset.delete', 'user.apply_limit_preset'] }
      }
    })
    expect(entries.map(({ action }) => action).sort()).toEqual([
      'limit_preset.create',
      'limit_preset.delete',
      'limit_preset.update',
      'user.apply_limit_preset'
    ])
    expect(entries.find(({ action }) => action === 'limit_preset.delete')).toMatchObject({
      targetType: 'limit_preset',
      targetId: made.id,
      change: { name: 'Pilot' }
    })
    expect(entries.find(({ action }) => action === 'user.apply_limit_preset')).toMatchObject({
      targetId: ANN.id,
      change: { presetId: made.id, override: { bots: 4, retentionDays: 'unlimited' } }
    })
    // The user is told as of any change of their limits
    expect(
      await database.notification.count({ where: { userId: ANN.id, kind: 'account.limits_changed' } })
    ).toBeGreaterThanOrEqual(2)
  })

  it('keeps the tags of users: users.view reads, users.manage changes, a title once in any case, the log, the filter, the export and not the cabinet', async () => {
    const vip = { title: 'VIP', colour: 'amber' }
    expect(code(await call(VIEWER, 'POST', '/admin/user-tags', vip))).toBe('permission_missing')
    expect((await call(BOB, 'GET', '/admin/user-tags')).status).toBe(403)
    expect((await call(OWNER, 'POST', '/admin/user-tags', { ...vip, colour: '#ff0000' })).status).toBe(400)
    expect((await call(OWNER, 'POST', '/admin/user-tags', { ...vip, title: '  ' })).status).toBe(400)
    const made = userTagSchema.parse((await call(OWNER, 'POST', '/admin/user-tags', vip)).body)
    expect(code(await call(OWNER, 'POST', '/admin/user-tags', { title: 'vip', colour: 'red' }))).toBe(
      'user_tag_title_taken'
    )
    const press = userTagSchema.parse(
      (await call(OWNER, 'POST', '/admin/user-tags', { title: 'Press', colour: 'blue' })).body
    )
    expect(code(await call(OWNER, 'PUT', `/admin/user-tags/${press.id}`, { title: 'VIP', colour: 'blue' }))).toBe(
      'user_tag_title_taken'
    )
    expect((await call(OWNER, 'PUT', `/admin/user-tags/${NONE}`, vip)).status).toBe(404)
    // The viewer reads the list and the tags of users, and changes nothing
    expect(userTagListSchema.parse((await call(VIEWER, 'GET', '/admin/user-tags')).body).tags).toEqual([
      { ...press, users: 0, reviewRules: 0 },
      { ...made, users: 0, reviewRules: 0 }
    ])
    expect(code(await call(VIEWER, 'PUT', `/admin/users/${ANN.id}/tags/${made.id}`))).toBe('permission_missing')
    expect(code(await call(VIEWER, 'DELETE', `/admin/user-tags/${made.id}`))).toBe('permission_missing')

    // Several tags on a user, once each
    for (const tag of [made, press, made]) {
      expect((await call(OWNER, 'PUT', `/admin/users/${ANN.id}/tags/${tag.id}`)).status).toBe(200)
    }
    expect((await call(OWNER, 'PUT', `/admin/users/${NONE}/tags/${made.id}`)).status).toBe(404)
    expect((await call(OWNER, 'PUT', `/admin/users/${ANN.id}/tags/${NONE}`)).status).toBe(404)
    const recoloured = userTagSchema.parse(
      (await call(OWNER, 'PUT', `/admin/user-tags/${made.id}`, { title: 'Friends', colour: 'teal' })).body
    )
    expect(
      userTagsOfUserSchema.parse((await call(OWNER, 'PUT', `/admin/users/${ANN.id}/tags/${press.id}`)).body).tags
    ).toEqual([recoloured, press])

    // The list shows them, and the filter keeps the users who hold every tag asked for
    const everyone = adminUserListSchema.parse((await search(VIEWER, {})).body).users
    expect(everyone.find(({ id }) => id === ANN.id)?.tags).toEqual([recoloured, press])
    expect(everyone.find(({ id }) => id === BOB.id)?.tags).toEqual([])
    expect(
      adminUserListSchema
        .parse((await search(VIEWER, { tags: [press.id, recoloured.id] })).body)
        .users.map(({ id }) => id)
    ).toEqual([ANN.id])
    await call(OWNER, 'PUT', `/admin/users/${BOB.id}/tags/${press.id}`)
    expect(
      adminUserListSchema
        .parse((await search(VIEWER, { tags: [press.id] })).body)
        .users.map(({ id }) => id)
        .sort()
    ).toEqual([ANN.id, BOB.id].sort())
    expect((await search(VIEWER, { tags: ['nope'] })).status).toBe(400)
    expect(
      adminUserDetailSchema.parse((await call(VIEWER, 'GET', `/admin/users/${ANN.id}`)).body).user.tags
    ).toHaveLength(2)

    // The user reads none of it in the cabinet, and the export of their data holds it
    expect(JSON.stringify((await call(ANN, 'GET', '/account')).body)).not.toContain('Friends')
    expect(JSON.stringify((await call(ANN, 'GET', '/session')).body)).not.toContain('Press')
    const exported = dataExportSchema.parse((await call(ANN, 'GET', '/account/export')).body)
    expect(exported.userTags?.map(({ title }) => title).sort()).toEqual(['Friends', 'Press'])

    // A deleted tag leaves its users, and says how many held it
    expect(await call(OWNER, 'DELETE', `/admin/user-tags/${press.id}`)).toEqual({
      status: 200,
      body: { deleted: true, users: 2 }
    })
    expect((await call(OWNER, 'DELETE', `/admin/user-tags/${press.id}`)).status).toBe(404)
    expect(adminUserDetailSchema.parse((await call(OWNER, 'GET', `/admin/users/${BOB.id}`)).body).user.tags).toEqual([])
    expect((await call(OWNER, 'DELETE', `/admin/users/${ANN.id}/tags/${recoloured.id}`)).status).toBe(200)
    expect((await call(OWNER, 'DELETE', `/admin/users/${ANN.id}/tags/${recoloured.id}`)).status).toBe(200)

    const entries = await database.auditEntry.findMany({
      where: { action: { startsWith: 'user_tag.' } },
      orderBy: { at: 'asc' }
    })
    expect(entries.map(({ action }) => action)).toEqual([
      'user_tag.create',
      'user_tag.create',
      'user_tag.update',
      'user_tag.delete'
    ])
    expect(entries.at(-1)).toMatchObject({
      targetType: 'user_tag',
      targetId: press.id,
      change: { title: 'Press', users: 2 }
    })
    // A tag put twice or taken twice is one entry each: the second changed nothing
    const holding = await database.auditEntry.findMany({
      where: { action: { in: ['user.tag_put', 'user.tag_take'] }, targetId: ANN.id }
    })
    expect(holding.map(({ action }) => action).sort()).toEqual(['user.tag_put', 'user.tag_put', 'user.tag_take'])
    expect(holding.find(({ action }) => action === 'user.tag_take')).toMatchObject({
      targetType: 'user',
      change: { tag: 'taken', tagId: made.id, title: 'Friends' }
    })
  })

  it('closes the test mode for a user with users.limits, and opens it again', async () => {
    const path = `/admin/users/${ANN.id}/test-mode`
    expect(code(await call(VIEWER, 'PUT', path, { closed: true }))).toBe('permission_missing')
    expect((await call(OWNER, 'PUT', path, { closed: 'yes' })).status).toBe(400)

    expect((await call(OWNER, 'PUT', path, { closed: true })).body).toMatchObject({ testMode: { closed: true } })
    expect((await call(ANN, 'GET', '/test-mode')).body).toMatchObject({ closed: true })
    expect((await call(OWNER, 'PUT', path, { closed: false })).body).toMatchObject({ testMode: { closed: false } })
    expect((await call(OWNER, 'PUT', `/admin/users/${NONE}/test-mode`, { closed: true })).status).toBe(404)
  })

  it('puts a user’s bots on the service’s keys with users.limits, and the log keeps the hint of the countries', async () => {
    const path = `/admin/users/${ANN.id}/service-keys`
    expect(code(await call(VIEWER, 'PUT', path, { on: true }))).toBe('permission_missing')
    expect((await call(OWNER, 'PUT', path, { on: 'yes' })).status).toBe(400)
    await database.user.update({ where: { id: ANN.id }, data: { timeZone: 'Europe/Berlin' } })

    const on = adminUserDetailSchema.parse((await call(OWNER, 'PUT', path, { on: true })).body)
    expect(on.serviceKeys).toEqual({ on: true, regionHint: true })
    expect((await call(ANN, 'GET', '/test-mode')).body).toMatchObject({ serviceKeys: true, regionRefused: false })
    expect((await call(ANN, 'GET', '/account/keys')).body).toMatchObject({ serviceKeys: true })
    expect((await call(OWNER, 'PUT', path, { on: false })).body).toMatchObject({ serviceKeys: { on: false } })
    expect((await call(ANN, 'GET', '/test-mode')).body).toMatchObject({ serviceKeys: false, regionRefused: true })
    expect((await call(OWNER, 'PUT', `/admin/users/${NONE}/service-keys`, { on: true })).status).toBe(404)

    const entries = await database.auditEntry.findMany({
      where: { action: 'user.service_keys', targetId: ANN.id },
      orderBy: { at: 'asc' }
    })
    expect(entries.map(({ change }) => change)).toEqual([
      { on: true, regionHint: true },
      { on: false, regionHint: true }
    ])
  })

  it('refuses to block a user who holds a role, and a user who is not there', async () => {
    expect(code(await call(OWNER, 'PUT', `/admin/users/${VIEWER.id}/block`))).toBe('user_is_admin')
    expect((await call(OWNER, 'PUT', `/admin/users/${OWNER.id}/block`)).status).toBe(409)
    expect((await call(OWNER, 'PUT', `/admin/users/${NONE}/block`)).status).toBe(404)
    expect((await call(VIEWER, 'GET', '/account/access')).status).toBe(200)
  })

  it('blocks a user: their next request and their sign-in are refused and their bots are paused; an unblock lets them in', async () => {
    // A run queued before the block, and the bot's schedule
    const botId = (await database.bot.findFirstOrThrow({ where: { userId: ANN.id } })).id
    await app.get<Runs>(RUNS).startScheduled(botId)
    const queued = await database.run.findFirstOrThrow({ where: { botId, state: 'queued' } })
    expect(await queue.scheduleIds(runsQueue())).not.toEqual([])

    const blocked = adminUserDetailSchema.parse((await call(OWNER, 'PUT', `/admin/users/${ANN.id}/block`)).body)
    expect(blocked.user.access).toBe('blocked')
    expect(blocked.bots).toMatchObject([{ state: 'paused', pauseReason: 'blocked' }])

    // The session that was open ended, and the request is refused whichever the route
    const refused = await call(ANN, 'GET', '/bots')
    expect([refused.status, code(refused)]).toEqual([401, 'unauthenticated'])
    const again = await fetch(`${url}/api/session`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'ann@example.com', password: annPassword })
    })
    expect(again.status).toBe(403)
    expect(apiErrorSchema.parse(await again.json()).code).toBe('account_blocked')
    expect(await database.session.count({ where: { userId: ANN.id } })).toBe(0)
    expect(await database.bot.count({ where: { userId: ANN.id, state: 'active' } })).toBe(0)

    // The schedules stopped as a pause stops them (I-66), and the run that was queued ends without going on to publish
    expect(await queue.scheduleIds(runsQueue())).toEqual([])
    expect(await app.get<Runs>(RUNS).begin(queued.id, 'search')).toBeNull()
    expect(await database.run.findUniqueOrThrow({ where: { id: queued.id } })).toMatchObject({
      state: 'skipped',
      skipReason: 'paused'
    })

    // A second block changes nothing; the list shows the state
    expect((await call(OWNER, 'PUT', `/admin/users/${ANN.id}/block`)).status).toBe(200)
    expect(adminUserListSchema.parse((await search(OWNER, { search: 'ann@' })).body).users[0]?.access).toBe('blocked')

    const unblocked = adminUserDetailSchema.parse((await call(OWNER, 'DELETE', `/admin/users/${ANN.id}/block`)).body)
    expect(unblocked.user.access).toBe('active')
    expect(unblocked.bots).toMatchObject([{ state: 'paused', pauseReason: 'blocked' }])
    // An unblock leaves the schedules off until the user resumes the bot
    expect(await queue.scheduleIds(runsQueue())).toEqual([])
    const back = await fetch(`${url}/api/session`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'ann@example.com', password: annPassword })
    })
    expect(back.status).toBe(200)
    const cookie = (back.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
    expect(botListSchema.parse((await call({ id: ANN.id, cookie }, 'GET', '/bots')).body).bots[0]).toMatchObject({
      state: 'paused',
      pauseReason: 'blocked'
    })
  })

  it('does not block a user who waits on the waiting list', async () => {
    await database.user.update({ where: { id: BOB.id }, data: { access: 'waiting' } })

    expect(code(await call(OWNER, 'PUT', `/admin/users/${BOB.id}/block`))).toBe('user_not_active')
  })
})
