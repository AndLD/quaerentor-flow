import { readFileSync } from 'node:fs'
import { type INestApplication, RequestMethod } from '@nestjs/common'
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants.js'
import { ModulesContainer } from '@nestjs/core'
import {
  AUDIT_ACTION,
  auditListSchema,
  type AuditEntry,
  PERMISSION,
  roleSchema,
  runSchema,
  USER_ACCESS_STATE
} from '@quaerentor/contracts'
import { ACCESS_CONTROL, type AccessControl, auditedOf, isAdminRoute } from '@quaerentor/modules/access'
import type { Database } from '@quaerentor/modules/database'
import { InMemoryJobQueue } from '@quaerentor/modules/queue'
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
const configuration = {
  ...owner,
  topics: owner.topics.filter((topic) => ids.includes(topic.id)).map((topic) => ({ ...topic, fixedItems: [] })),
  include: owner.include.filter((words) => ids.includes(words.topicId)),
  retention: { enabled: true, days: 14 }
}

describe('the audit log of the admin area', () => {
  let app: INestApplication
  let url: string
  let database: Database
  let drop: () => Promise<void>
  let OWNER: SignedInUser
  let VIEWER: SignedInUser
  let ANN: SignedInUser
  // Ann is blocked on the way, which ends their sessions; Bob has the bot
  let BOB: SignedInUser
  const cognito = new CognitoStub()

  async function call(
    user: SignedInUser | null,
    method: string,
    path: string,
    body?: unknown,
    status = 200
  ): Promise<unknown> {
    const response = await fetch(`${url}/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...(user && { cookie: user.cookie }) },
      ...(body !== undefined && { body: JSON.stringify(body) })
    })
    expect([path, response.status]).toEqual([path, status])
    return response.json()
  }

  const log = async (filter: object = {}): Promise<AuditEntry[]> =>
    auditListSchema.parse(await call(OWNER, 'POST', '/admin/audit/search', filter)).entries

  /** The entry that the latest request wrote. */
  const latest = async (): Promise<AuditEntry> => (await log())[0] as AuditEntry

  const wrote = async (entry: object): Promise<void> => {
    expect(await latest()).toMatchObject({ actor: { id: OWNER.id, email: 'owner@example.com' }, ...entry })
  }

  /** The id of the skipped run that the latest refused press left on the bot, which its entry names (I-132). */
  const skippedRunOf = async (botId: string): Promise<string> =>
    (await database.run.findFirstOrThrow({ where: { botId, state: 'skipped' }, orderBy: { createdAt: 'desc' } })).id

  beforeAll(async () => {
    const test = await createTestDatabase('api_audit')
    database = test.database
    drop = test.drop
    await cognito.start()
    app = await createApp(
      { logger: false },
      testServices({ database, identity: stubIdentity(cognito), queue: new InMemoryJobQueue() })
    )
    await app.listen(0)
    url = await app.getUrl()
    OWNER = await signedInWithSecondFactor(url, cognito, 'owner@example.com')
    VIEWER = await signedInWithSecondFactor(url, cognito, 'viewer@example.com')
    ANN = await signedIn(url, cognito, 'ann@example.com')
    BOB = await signedIn(url, cognito, 'bob@example.com')
    expect((await app.get<AccessControl>(ACCESS_CONTROL).firstSuperAdmin('owner@example.com')).ok).toBe(true)
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('keeps the first super-admin as the server’s command', async () => {
    expect((await log()).at(-1)).toMatchObject({
      actor: null,
      action: AUDIT_ACTION.AdminFirstSuperAdmin,
      target: { type: 'user', id: OWNER.id, email: 'owner@example.com' }
    })
  })

  it('writes the roles made, changed, given, taken and deleted', async () => {
    const role = roleSchema.parse(
      await call(OWNER, 'POST', '/admin/roles', { name: 'watchers', permissions: [PERMISSION.UsersView] })
    )
    await wrote({
      action: AUDIT_ACTION.RoleCreate,
      target: { type: 'role', id: role.id },
      change: { name: 'watchers', permissions: ['users.view'] }
    })
    await call(OWNER, 'PUT', `/admin/roles/${role.id}`, { name: 'lookers', permissions: [PERMISSION.UsersView] })
    await wrote({ action: AUDIT_ACTION.RoleUpdate, change: { name: 'lookers' } })
    await call(OWNER, 'PUT', `/admin/admins/${VIEWER.id}/roles/${role.id}`)
    await wrote({
      action: AUDIT_ACTION.AdminGrantRole,
      target: { type: 'user', id: VIEWER.id, email: 'viewer@example.com' },
      change: { roleId: role.id, role: 'lookers' }
    })
    await call(OWNER, 'DELETE', `/admin/admins/${VIEWER.id}/roles/${role.id}`)
    await wrote({ action: AUDIT_ACTION.AdminRevokeRole, change: { roleId: role.id, role: 'lookers' } })
    await call(OWNER, 'DELETE', `/admin/roles/${role.id}`)
    await wrote({ action: AUDIT_ACTION.RoleDelete, target: { id: role.id }, change: { name: 'lookers' } })
  })

  it('writes nothing for a request that was refused or only read', async () => {
    const before = (await log()).length
    await call(OWNER, 'POST', '/admin/roles', { name: 'super-admin', permissions: [] }, 409)
    await call(OWNER, 'POST', '/admin/users/search', {})
    await call(OWNER, 'GET', '/admin/roles')
    expect(await log()).toHaveLength(before)
  })

  it('writes the actions on a user and on the sign-up', async () => {
    await call(OWNER, 'PUT', `/admin/users/${ANN.id}/limits`, {
      bots: 3,
      topicsPerBot: null,
      runsPer24Hours: null,
      fixedItemsPerBot: null,
      retentionDays: null,
      dataRequestTestsPerDay: null,
      sentenceLength: null,
      guestsPerBot: null
    })
    await wrote({ action: AUDIT_ACTION.UserLimits, target: { id: ANN.id }, change: { bots: 3 } })
    await call(OWNER, 'PUT', `/admin/users/${ANN.id}/block`)
    await wrote({ action: AUDIT_ACTION.UserBlock, target: { type: 'user', id: ANN.id, email: 'ann@example.com' } })
    await call(OWNER, 'DELETE', `/admin/users/${ANN.id}/block`)
    await wrote({ action: AUDIT_ACTION.UserUnblock, target: { id: ANN.id } })

    await call(OWNER, 'PUT', '/admin/signup', { open: true, waitingList: false, cap: 100 })
    await wrote({ action: AUDIT_ACTION.SignupSwitches, target: { type: 'signup', id: null }, change: { cap: 100 } })
    await database.user.update({ where: { id: VIEWER.id }, data: { access: USER_ACCESS_STATE.Waiting } })
    await call(OWNER, 'PUT', `/admin/signup/waiting/${VIEWER.id}/approval`)
    await wrote({ action: AUDIT_ACTION.WaitlistApprove, target: { id: VIEWER.id } })
    await database.user.update({ where: { id: VIEWER.id }, data: { access: USER_ACCESS_STATE.Waiting } })
    await call(OWNER, 'DELETE', `/admin/signup/waiting/${VIEWER.id}`)
    await wrote({ action: AUDIT_ACTION.WaitlistRemove, target: { id: VIEWER.id, email: null } })
  })

  it('writes the actions on a bot and its runs, and only a confirmed clearing', async () => {
    const bot = (await call(BOB, 'POST', '/bots', { name: 'News', configuration })) as { id: string }
    await call(OWNER, 'PUT', `/admin/bots/${bot.id}/pause`)
    await wrote({ action: AUDIT_ACTION.BotPause, target: { type: 'bot', id: bot.id }, change: { name: 'News' } })
    await call(OWNER, 'PUT', `/admin/bots/${bot.id}/resume`)
    await wrote({ action: AUDIT_ACTION.BotResume })
    // The case found on production (I-127): the press refused while a preview is being written left a skipped run and no entry
    await call(BOB, 'POST', `/bots/${bot.id}/runs/preview`)
    await call(OWNER, 'POST', `/admin/bots/${bot.id}/runs`, undefined, 409)
    await wrote({
      action: AUDIT_ACTION.BotRun,
      target: { id: bot.id },
      change: { refused: 'previewing', runId: await skippedRunOf(bot.id) }
    })
    await database.run.updateMany({ where: { botId: bot.id, trigger: 'preview' }, data: { state: 'previewed' } })
    const run = runSchema.parse(await call(OWNER, 'POST', `/admin/bots/${bot.id}/runs`, undefined, 201))
    await wrote({ action: AUDIT_ACTION.BotRun, target: { id: bot.id }, change: { runId: run.id } })
    // A press refused because a run is going is kept as a skipped run of the bot, so the log keeps it too (I-127)
    await call(OWNER, 'POST', `/admin/bots/${bot.id}/runs`, undefined, 409)
    await wrote({
      action: AUDIT_ACTION.BotRun,
      target: { id: bot.id },
      change: { refused: 'running', runId: await skippedRunOf(bot.id) }
    })

    await database.run.updateMany({ where: { botId: bot.id }, data: { state: 'published' } })
    const before = (await log()).length
    await call(OWNER, 'POST', `/admin/bots/${bot.id}/runs/${run.id}/clear`, {})
    expect(await log()).toHaveLength(before)
    await call(OWNER, 'POST', `/admin/bots/${bot.id}/runs/${run.id}/clear`, { confirm: true })
    await wrote({ action: AUDIT_ACTION.RunClear, target: { type: 'run', id: run.id }, change: { botId: bot.id } })

    // A used up limit keeps a skipped run as well; a refusal that keeps nothing writes nothing
    await call(OWNER, 'PUT', `/admin/users/${BOB.id}/limits`, {
      bots: null,
      topicsPerBot: null,
      runsPer24Hours: 1,
      fixedItemsPerBot: null,
      retentionDays: null,
      dataRequestTestsPerDay: null,
      sentenceLength: null,
      guestsPerBot: null
    })
    await call(OWNER, 'POST', `/admin/bots/${bot.id}/runs`, undefined, 429)
    await wrote({
      action: AUDIT_ACTION.BotRun,
      target: { id: bot.id },
      change: { refused: 'limit', runId: await skippedRunOf(bot.id) }
    })
    const kept = (await log()).length
    await call(OWNER, 'POST', `/admin/bots/${OWNER.id}/runs`, undefined, 404)
    expect(await log()).toHaveLength(kept)
  })

  it('narrows to an action, an admin and an object, for audit.view alone', async () => {
    expect((await log({ action: AUDIT_ACTION.UserBlock })).map((entry) => entry.action)).toEqual(['user.block'])
    expect(await log({ admin: 'nobody@' })).toEqual([])
    expect((await log({ admin: 'OWNER@' })).length).toBeGreaterThan(10)
    expect((await log({ admin: OWNER.id, target: ANN.id })).map((entry) => entry.action)).toEqual([
      'user.unblock',
      'user.block',
      'user.limits'
    ])
    await call(BOB, 'POST', '/admin/audit/search', {}, 403)
    await call(null, 'POST', '/admin/audit/search', {}, 401)
  })

  it('has an action for every route of the admin area that changes something', () => {
    const routes: string[] = []
    for (const module of app.get(ModulesContainer).values()) {
      for (const { metatype } of module.controllers.values()) {
        const controller = metatype as { prototype: Record<string, unknown> }
        for (const name of Object.getOwnPropertyNames(controller.prototype)) {
          const handler = controller.prototype[name]
          if (typeof handler !== 'function') continue
          const method = Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod | undefined
          if (method === undefined || method === RequestMethod.GET) continue
          if (!isAdminRoute(controller, handler)) continue
          const path = `${String(Reflect.getMetadata(PATH_METADATA, controller))}/${String(Reflect.getMetadata(PATH_METADATA, handler))}`
          // A search takes a body so that an email is in no address, and a preview takes one for the number; neither changes anything
          if (auditedOf(handler) === undefined && !path.endsWith('search') && !path.endsWith('preview'))
            routes.push(`${String(method)} ${path}`)
        }
      }
    }
    expect(routes).toEqual([])
  })
})
