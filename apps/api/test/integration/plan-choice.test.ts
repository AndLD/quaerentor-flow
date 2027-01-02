import { readFileSync } from 'node:fs'
import type { INestApplication } from '@nestjs/common'
import {
  API_ERROR_CODE,
  BOT_STATE,
  botSchema,
  BUYING,
  notificationListSchema,
  PERMISSION,
  PLAN_CHOICE_BOT_STATE,
  PAYMENT_MODE,
  planChoiceSchema,
  roleSchema
} from '@quaerentor/contracts'
import { ACCESS_CONTROL, type AccessControl } from '@quaerentor/modules/access'
import { BILLING_JOBS, type BillingJobs, FakePaymentGateway, NoPaymentGateway } from '@quaerentor/modules/billing'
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
) as Record<string, unknown>

const HOUR_MS = 60 * 60 * 1000

describe("the API's choice of what stays active when a plan shrinks (task 17.9)", () => {
  let app: INestApplication
  let url: string
  let database: Database
  let drop: () => Promise<void>
  const cognito = new CognitoStub()
  const queue = new InMemoryJobQueue()
  let OWNER: SignedInUser
  let SELLER: SignedInUser
  let ANN: SignedInUser
  let BOB: SignedInUser
  let OLD_HAND: SignedInUser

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
    return { status: response.status, body: await response.json().catch(() => ({})) }
  }

  const botsOf = (user: SignedInUser): Promise<{ id: string; state: string; pauseReason: string | null }[]> =>
    database.bot.findMany({
      where: { userId: user.id },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true, state: true, pauseReason: true }
    })
  const makeBots = async (user: SignedInUser, count: number): Promise<string[]> => {
    const ids: string[] = []
    for (let n = 1; n <= count; n += 1) {
      const response = await call(user, 'POST', '/bots', {
        name: `Bot ${String(n)}`,
        configuration: { ...owner, tags: [] }
      })
      if (response.status !== 200) throw new Error(JSON.stringify(response))
      const made = botSchema.parse(response.body)
      ids.push(made.id)
    }
    return ids
  }
  const job = (): Promise<void> => app.get<BillingJobs>(BILLING_JOBS).run()
  const told = async (user: SignedInUser): Promise<string[]> =>
    notificationListSchema
      .parse((await call(user, 'POST', '/notifications/search', {})).body)
      .items.map(({ kind }) => kind)
  const endTrial = async (user: SignedInUser): Promise<void> => {
    await database.trial.updateMany({
      where: { userId: user.id },
      data: { startedAt: new Date(Date.now() - 8 * 24 * HOUR_MS), endsAt: new Date(Date.now() - HOUR_MS) }
    })
    await job()
  }

  beforeAll(async () => {
    const test = await createTestDatabase('api_plan_choice')
    database = test.database
    drop = test.drop
    await cognito.start()
    // A live store is set, else buying stays closed whatever the switch says (17.15); the trial asks nothing of it
    const live = new FakePaymentGateway({ now: () => new Date() }, 'live-secret', PAYMENT_MODE.Live)
    app = await createApp(
      { logger: false },
      testServices({
        database,
        identity: stubIdentity(cognito),
        queue,
        gateways: { live, test: new NoPaymentGateway() }
      })
    )
    await app.listen(0)
    url = await app.getUrl()
    OWNER = await signedInWithSecondFactor(url, cognito, 'owner@example.com')
    expect((await app.get<AccessControl>(ACCESS_CONTROL).firstSuperAdmin('owner@example.com')).ok).toBe(true)
    SELLER = await signedInWithSecondFactor(url, cognito, 'seller@example.com')
    const role = roleSchema.parse(
      (await call(OWNER, 'POST', '/admin/roles', { name: 'Seller', permissions: [PERMISSION.BuyingManage] })).body
    )
    expect((await call(OWNER, 'PUT', `/admin/admins/${SELLER.id}/roles/${role.id}`)).status).toBe(200)
    ANN = await signedIn(url, cognito, 'ann@example.com')
    BOB = await signedIn(url, cognito, 'bob@example.com')
    OLD_HAND = await signedIn(url, cognito, 'oldhand@example.com')
    await call(SELLER, 'PUT', '/admin/billing/buying', { position: BUYING.Everyone, tagId: null })
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('leaves an account that never had a plan as it is, however many bots it holds over the Free plan', async () => {
    // The Free plan holds one bot and two topics; a user made four bots of the owner's size while it allowed them, as on production today
    for (const n of [1, 2, 3, 4]) {
      const at = new Date(`2026-12-0${String(n)}T10:00:00Z`)
      const id = `00000000-0000-4000-8000-00000000010${String(n)}`
      await database.bot.create({
        data: {
          id,
          userId: OLD_HAND.id,
          name: `Old ${String(n)}`,
          state: BOT_STATE.Active,
          version: 1,
          createdAt: at,
          updatedAt: at
        }
      })
      await database.botVersion.create({
        data: { botId: id, version: 1, createdAt: at, configuration: { ...owner, tags: [] } as never }
      })
    }

    await job()
    await job()

    expect((await botsOf(OLD_HAND)).map(({ state }) => state)).toEqual([
      BOT_STATE.Active,
      BOT_STATE.Active,
      BOT_STATE.Active,
      BOT_STATE.Active
    ])
    expect(await database.planChoice.count({ where: { userId: OLD_HAND.id } })).toBe(0)
    expect(planChoiceSchema.parse((await call(OLD_HAND, 'GET', '/billing/plan-choice')).body)).toMatchObject({
      open: false,
      bots: []
    })
    expect(await told(OLD_HAND)).not.toContain('account.plan_choice')
  })

  it('pauses by the plan, when a trial ends, every bot but the oldest, tells the user once, and shows the choice', async () => {
    expect((await call(ANN, 'POST', '/billing/trial')).status).toBe(200)
    const [first, second, third] = await makeBots(ANN, 3)

    await endTrial(ANN)
    await job()

    expect(await botsOf(ANN)).toEqual([
      { id: first, state: BOT_STATE.Active, pauseReason: null },
      { id: second, state: BOT_STATE.Paused, pauseReason: 'plan' },
      { id: third, state: BOT_STATE.Paused, pauseReason: 'plan' }
    ])
    expect((await told(ANN)).filter((kind) => kind === 'account.plan_choice')).toHaveLength(1)
    const choice = planChoiceSchema.parse((await call(ANN, 'GET', '/billing/plan-choice')).body)
    expect(choice).toMatchObject({ open: true, chosen: false, limits: { bots: 1, topicsPerBot: 2 } })
    expect(choice.bots.map(({ id, state }) => [id, state])).toEqual([
      [first, PLAN_CHOICE_BOT_STATE.Active],
      [second, PLAN_CHOICE_BOT_STATE.Resting],
      [third, PLAN_CHOICE_BOT_STATE.Resting]
    ])
    // A press on "resume" does not take a place the plan has not got; the choice does
    const resumed = await call(ANN, 'POST', `/bots/${second ?? ''}/resume`)
    expect(resumed.status).toBe(409)
    expect(resumed.body).toMatchObject({ code: API_ERROR_CODE.BotPausedByPlan })
  })

  it('keeps what the user chose, refuses more than the plan allows, and is asked of nobody else', async () => {
    const [first, second, third] = (await botsOf(ANN)).map(({ id }) => id)
    const refused = await call(ANN, 'PUT', '/billing/plan-choice', {
      bots: [first, second],
      topics: {},
      fixedItems: {},
      guests: {}
    })
    expect(refused.status).toBe(422)
    expect(refused.body).toMatchObject({ code: API_ERROR_CODE.PlanChoiceRefused })
    expect((await botsOf(ANN)).map(({ state }) => state)).toEqual([
      BOT_STATE.Active,
      BOT_STATE.Paused,
      BOT_STATE.Paused
    ])

    const saved = await call(ANN, 'PUT', '/billing/plan-choice', {
      bots: [third],
      topics: {},
      fixedItems: {},
      guests: {}
    })

    expect(saved.status).toBe(200)
    expect(planChoiceSchema.parse(saved.body)).toMatchObject({ open: true, chosen: true })
    expect(await botsOf(ANN)).toEqual([
      { id: first, state: BOT_STATE.Paused, pauseReason: 'plan' },
      { id: second, state: BOT_STATE.Paused, pauseReason: 'plan' },
      { id: third, state: BOT_STATE.Active, pauseReason: null }
    ])
    expect(await database.bot.count({ where: { userId: ANN.id, deletedAt: null } })).toBe(3)
    // Bob's plan did not shrink: there is nothing for him to choose, and a choice of his is refused
    expect(
      (await call(BOB, 'PUT', '/billing/plan-choice', { bots: [], topics: {}, fixedItems: {}, guests: {} })).status
    ).toBe(422)
    expect((await call(null, 'GET', '/billing/plan-choice')).status).toBe(401)
  })

  it('gives the bots back when the plan allows them again, and the choice closes', async () => {
    const granted = await call(OWNER, 'POST', `/admin/users/${ANN.id}/plan-grants`, { plan: 'pro', endsAt: null })
    expect(granted.status).toBe(201)

    await job()

    expect((await botsOf(ANN)).map(({ state }) => state)).toEqual([
      BOT_STATE.Active,
      BOT_STATE.Active,
      BOT_STATE.Active
    ])
    expect(planChoiceSchema.parse((await call(ANN, 'GET', '/billing/plan-choice')).body)).toMatchObject({ open: false })
    expect(await database.planChoice.count({ where: { userId: ANN.id } })).toBe(0)
  })
})
