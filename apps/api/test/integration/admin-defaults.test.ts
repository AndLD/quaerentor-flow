import { readFileSync } from 'node:fs'
import type { INestApplication } from '@nestjs/common'
import {
  apiErrorSchema,
  botSchema,
  PERMISSION,
  plansSchema,
  roleSchema,
  serviceDefaultsSchema,
  usageSchema
} from '@quaerentor/contracts'
import { ACCESS_CONTROL, type AccessControl } from '@quaerentor/modules/access'
import type { Database } from '@quaerentor/modules/database'
import { createApp } from '../../src/create-app.js'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { testServices } from '../support/services.js'
import { signedIn, signedInWithSecondFactor, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { createTestDatabase } from './support/test-database.js'

const fixture = JSON.parse(
  readFileSync(
    new URL('../../../../packages/contracts/test/fixtures/owner-configuration.json', import.meta.url),
    'utf8'
  )
) as { topics: { id: string; fixedItems?: unknown[] }[]; include: { topicId: string }[] } & Record<string, unknown>
// The owner's configuration names a schedule; a new bot's here names none
const owner = Object.fromEntries(Object.entries(fixture).filter(([key]) => key !== 'schedule')) as typeof fixture

/** A configuration that names no schedule, within what the Free plan allows a bot: two topics, no fixed item, no retention. */
const withoutSchedule = {
  ...owner,
  topics: owner.topics.slice(0, 2).map((topic) => ({ ...topic, fixedItems: [] })),
  include: owner.include.filter((words) => owner.topics.slice(0, 2).some((topic) => topic.id === words.topicId)),
  retention: { enabled: false, days: 14 }
}

describe("the API's defaults of the service in the admin area", () => {
  let app: INestApplication
  let url: string
  let database: Database
  let drop: () => Promise<void>
  let OWNER: SignedInUser
  let VIEWER: SignedInUser
  let ANN: SignedInUser
  let BOB: SignedInUser
  const cognito = new CognitoStub()

  async function call(
    user: SignedInUser,
    method: string,
    path: string,
    body?: unknown
  ): Promise<{ status: number; body: unknown }> {
    const response = await fetch(`${url}/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', cookie: user.cookie },
      ...(body !== undefined && { body: JSON.stringify(body) })
    })
    return { status: response.status, body: await response.json() }
  }

  const freeLimits = {
    bots: 1,
    topicsPerBot: 2,
    runsPer24Hours: 2,
    fixedItemsPerBot: 0,
    retentionDays: 14,
    dataRequestTestsPerDay: 20,
    sentenceLength: 500,
    guestsPerBot: 1
  }

  const code = (answer: { body: unknown }): string => apiErrorSchema.parse(answer.body).code
  const createBot = (user: SignedInUser): ReturnType<typeof call> =>
    call(user, 'POST', '/bots', { name: 'News', configuration: withoutSchedule })
  const timesOf = (answer: { body: unknown }): string[] => botSchema.parse(answer.body).configuration.schedule.times

  beforeAll(async () => {
    const test = await createTestDatabase('api_admin_defaults')
    database = test.database
    drop = test.drop
    await cognito.start()
    app = await createApp({ logger: false }, testServices({ database, identity: stubIdentity(cognito) }))
    await app.listen(0)
    url = await app.getUrl()
    OWNER = await signedInWithSecondFactor(url, cognito, 'owner@example.com')
    VIEWER = await signedInWithSecondFactor(url, cognito, 'viewer@example.com')
    ANN = await signedIn(url, cognito, 'ann@example.com')
    BOB = await signedIn(url, cognito, 'bob@example.com')
    expect((await app.get<AccessControl>(ACCESS_CONTROL).firstSuperAdmin('owner@example.com')).ok).toBe(true)
    const role = roleSchema.parse(
      (await call(OWNER, 'POST', '/admin/roles', { name: 'watchers', permissions: [PERMISSION.DashboardView] })).body
    )
    expect((await call(OWNER, 'PUT', `/admin/admins/${VIEWER.id}/roles/${role.id}`)).status).toBe(200)
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('shows the defaults and lets only defaults.manage read or change them', async () => {
    for (const [method, path, body] of [
      ['GET', '/admin/defaults'],
      ['PUT', '/admin/defaults/schedule', { times: ['08:00'] }],
      ['PUT', '/admin/defaults/plans/free', { bots: 3 }]
    ] as const) {
      expect(code(await call(VIEWER, method, path, body))).toBe('permission_missing')
    }

    const read = serviceDefaultsSchema.parse((await call(OWNER, 'GET', '/admin/defaults')).body)
    expect(read.schedule).toEqual({ times: ['09:00'] })
    // The three plans of the catalog (task 17.2), each with the limits the code starts it with
    expect(read.plans.map(({ id }) => id)).toEqual(['free', 'plus', 'pro'])
    expect(read.plans[0]).toEqual({
      id: 'free',
      limits: {
        bots: 1,
        topicsPerBot: 2,
        runsPer24Hours: 2,
        fixedItemsPerBot: 0,
        retentionDays: 14,
        dataRequestTestsPerDay: 20,
        sentenceLength: 500,
        guestsPerBot: 1
      }
    })
    expect(read.plans.map(({ limits }) => limits.bots)).toEqual([1, 2, 5])
  })

  it('gives a new bot the schedule that an admin set, and changes no bot that exists', async () => {
    const before = await createBot(ANN)
    expect(timesOf(before)).toEqual(['09:00'])

    const refused = await call(OWNER, 'PUT', '/admin/defaults/schedule', { times: ['08:00', '09:00'] })
    expect(refused.status).toBe(400)
    expect((await call(OWNER, 'PUT', '/admin/defaults/schedule', { times: [] })).status).toBe(400)
    expect(timesOf(await createBot(BOB))).toEqual(['09:00'])

    expect((await call(OWNER, 'PUT', '/admin/defaults/schedule', { times: ['07:30', '19:30'] })).body).toEqual({
      changed: true
    })
    expect(serviceDefaultsSchema.parse((await call(OWNER, 'GET', '/admin/defaults')).body).schedule).toEqual({
      times: ['07:30', '19:30']
    })
    const after = await call(ANN, 'GET', `/bots/${botSchema.parse(before.body).id}`)
    expect(timesOf(after)).toEqual(['09:00'])
    // BOB's plan allows one bot: the second user makes the new one
    const next = await call(OWNER, 'PUT', '/admin/defaults/plans/free', { ...freeLimits, bots: 3 })
    expect(next.status).toBe(200)
    const made = await createBot(BOB)
    expect(timesOf(made)).toEqual(['07:30', '19:30'])
    // A bot that names its schedule keeps it
    const own = await call(BOB, 'POST', '/bots', {
      name: 'Own',
      configuration: { ...withoutSchedule, schedule: { times: ['12:00'] } }
    })
    expect(timesOf(own)).toEqual(['12:00'])
  })

  it('applies the limits of a plan that an admin set to every user of it, at once, in the limits and the plans', async () => {
    const limits = { ...freeLimits, bots: 3, runsPer24Hours: 6 }

    expect((await call(OWNER, 'PUT', '/admin/defaults/plans/free', limits)).body).toEqual({ changed: true })
    expect(usageSchema.parse((await call(ANN, 'GET', '/account/limits')).body)).toMatchObject({ limits, runsLeft: 6 })
    expect(plansSchema.parse((await call(ANN, 'GET', '/plans')).body).plans[0]).toMatchObject({ id: 'free', limits })
    expect((await createBot(ANN)).status).toBe(200)
    expect((await createBot(ANN)).status).toBe(200)

    // A limit raised for one user never lowers what the plan gives
    const lower = { ...limits, bots: 1 }
    expect((await call(OWNER, 'PUT', '/admin/defaults/plans/free', lower)).status).toBe(200)
    expect(usageSchema.parse((await call(ANN, 'GET', '/account/limits')).body).limits.bots).toBe(1)
    expect(code(await createBot(ANN))).toBe('bot_limit')
  })

  it('refuses a plan that does not exist and limits that are no whole numbers from 0, and keeps the audit of the changes', async () => {
    expect((await call(OWNER, 'PUT', '/admin/defaults/plans/gone', freeLimits)).status).toBe(404)
    for (const bad of [
      { ...freeLimits, bots: -1 },
      { ...freeLimits, bots: 'unlimited' },
      { ...freeLimits, bots: 1.5 },
      { bots: 3 }
    ]) {
      expect((await call(OWNER, 'PUT', '/admin/defaults/plans/free', bad)).status).toBe(400)
    }
    const entries = await database.auditEntry.findMany({ where: { targetType: 'defaults' } })

    expect(entries.map(({ action, targetId }) => [action, targetId]).sort()).toEqual(
      [
        ['defaults.schedule', 'schedule'],
        ['defaults.plan_limits', 'plan:free'],
        ['defaults.plan_limits', 'plan:free'],
        ['defaults.plan_limits', 'plan:free']
      ].sort()
    )
  })
})
