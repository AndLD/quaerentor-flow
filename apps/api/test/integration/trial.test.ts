import { readFileSync } from 'node:fs'
import type { INestApplication } from '@nestjs/common'
import {
  adminTrialSchema,
  API_ERROR_CODE,
  AUDIT_ACTION,
  auditListSchema,
  BOT_STATE,
  botSchema,
  BUYING,
  myTrialSchema,
  notificationListSchema,
  PAYMENT_MODE,
  PERMISSION,
  roleSchema,
  TRIAL_STATE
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

const DAY_MS = 24 * 60 * 60 * 1000
const HOUR_MS = 60 * 60 * 1000

describe("the API's trial (task 17.4)", () => {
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
  let CARL: SignedInUser
  let DORA: SignedInUser
  let EARLY_TAG = ''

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

  const trialOf = async (user: SignedInUser): Promise<ReturnType<typeof myTrialSchema.parse>> =>
    myTrialSchema.parse((await call(user, 'GET', '/billing/trial')).body)
  const planOf = async (user: SignedInUser): Promise<string | undefined> =>
    (await database.user.findUnique({ where: { id: user.id }, select: { plan: true } }))?.plan
  const buying = (position: string, tagId: string | null = null): Promise<unknown> =>
    call(SELLER, 'PUT', '/admin/billing/buying', { position, tagId })
  const told = async (user: SignedInUser): Promise<string[]> =>
    notificationListSchema
      .parse((await call(user, 'POST', '/notifications/search', {})).body)
      .items.map(({ kind }) => kind)
  /** The clock of the service is the real one: a trial's time is moved in the store, as the job reads it. */
  const moveTrial = (user: SignedInUser, endsInMs: number): Promise<unknown> =>
    database.trial.updateMany({
      where: { userId: user.id },
      data: { startedAt: new Date(Date.now() + endsInMs - 7 * DAY_MS), endsAt: new Date(Date.now() + endsInMs) }
    })

  beforeAll(async () => {
    const test = await createTestDatabase('api_trial')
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
    CARL = await signedIn(url, cognito, 'carl@example.com')
    DORA = await signedIn(url, cognito, 'dora@example.com')
    EARLY_TAG = (
      (await call(OWNER, 'POST', '/admin/user-tags', { title: 'Early', colour: 'blue' })).body as { id: string }
    ).id
    expect((await call(OWNER, 'PUT', `/admin/users/${ANN.id}/tags/${EARLY_TAG}`)).status).toBe(200)
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('begins no trial while buying is closed, by the API either, and says that it comes with the opening', async () => {
    expect(await trialOf(ANN)).toEqual({ state: TRIAL_STATE.Closed, days: 7, endsAt: null })

    const refused = await call(ANN, 'POST', '/billing/trial')

    expect(refused.status).toBe(403)
    expect(refused.body).toMatchObject({ code: API_ERROR_CODE.BuyingClosed })
    expect(await database.trial.count()).toBe(0)
    expect(await planOf(ANN)).toBe('free')
    expect((await call(null, 'GET', '/billing/trial')).status).toBe(401)
  })

  it('begins one only for the people the switch lets in, and gives them a week of Pro', async () => {
    expect((await buying(BUYING.Tagged, EARLY_TAG)) && (await trialOf(ANN)).state).toBe(TRIAL_STATE.Available)
    expect((await trialOf(BOB)).state).toBe(TRIAL_STATE.Closed)
    expect((await call(BOB, 'POST', '/billing/trial')).status).toBe(403)

    const started = await call(ANN, 'POST', '/billing/trial')

    expect(started.status).toBe(200)
    const trial = myTrialSchema.parse(started.body)
    expect(trial.state).toBe(TRIAL_STATE.Running)
    expect(new Date(trial.endsAt ?? '').getTime() - Date.now()).toBeGreaterThan(6.9 * DAY_MS)
    expect(await planOf(ANN)).toBe('pro')
  })

  it('begins one for an account only once', async () => {
    const again = await call(ANN, 'POST', '/billing/trial')

    expect(again.status).toBe(409)
    expect(again.body).toMatchObject({ code: API_ERROR_CODE.TrialRunning })
  })

  it('goes on to its end when buying is closed again', async () => {
    await buying(BUYING.Closed)

    expect((await trialOf(ANN)).state).toBe(TRIAL_STATE.Running)
    expect(await planOf(ANN)).toBe('pro')
    expect((await call(BOB, 'POST', '/billing/trial')).status).toBe(403)
  })

  it('sets its length for an admin who may manage buying, audits it, and keeps the end of one that runs', async () => {
    expect((await call(ANN, 'PUT', '/admin/billing/trial', { days: 3 })).status).toBe(403)
    expect((await call(SELLER, 'PUT', '/admin/billing/trial', { days: 0 })).status).toBe(400)
    expect((await call(SELLER, 'PUT', '/admin/billing/trial', { days: 91 })).status).toBe(400)
    expect(adminTrialSchema.parse((await call(SELLER, 'GET', '/admin/billing/trial')).body).days).toBe(7)

    const set = await call(SELLER, 'PUT', '/admin/billing/trial', { days: 3 })

    expect(adminTrialSchema.parse(set.body)).toMatchObject({ days: 3, changedBy: { id: SELLER.id } })
    const log = auditListSchema.parse(
      (await call(OWNER, 'POST', '/admin/audit/search', { action: AUDIT_ACTION.TrialSet })).body
    )
    expect(log.entries[0]).toMatchObject({ action: AUDIT_ACTION.TrialSet, change: { days: 3 } })
    await buying(BUYING.Everyone)
    expect((await trialOf(ANN)).days).toBe(3)
    const started = myTrialSchema.parse((await call(BOB, 'POST', '/billing/trial')).body)
    expect(new Date(started.endsAt ?? '').getTime() - Date.now()).toBeLessThan(3.1 * DAY_MS)
    expect(await database.trial.findFirst({ where: { userId: ANN.id } })).toMatchObject({ kind: 'real' })
    await call(SELLER, 'PUT', '/admin/billing/trial', { days: 7 })
  })

  it('drops the account to the Free plan at its end, keeps the oldest bot active and pauses the rest by the plan: nothing is deleted (17.9)', async () => {
    // Pro holds five bots, and Free one
    expect((await call(CARL, 'POST', '/billing/trial')).status).toBe(200)
    const made = await Promise.all(
      [1, 2, 3].map(async (n) =>
        botSchema.parse(
          (await call(CARL, 'POST', '/bots', { name: `Bot ${String(n)}`, configuration: { ...owner, tags: [] } })).body
        )
      )
    )
    expect(made).toHaveLength(3)

    await moveTrial(CARL, -HOUR_MS)
    await app.get<BillingJobs>(BILLING_JOBS).run()

    expect(await planOf(CARL)).toBe('free')
    expect((await trialOf(CARL)).state).toBe(TRIAL_STATE.Used)
    const kept = await database.bot.findMany({
      where: { userId: CARL.id },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }]
    })
    expect(kept).toHaveLength(3)
    expect(kept.map(({ state }) => state)).toEqual([BOT_STATE.Active, BOT_STATE.Paused, BOT_STATE.Paused])
    expect(kept.map(({ pauseReason }) => pauseReason)).toEqual([null, 'plan', 'plan'])
    expect((await call(CARL, 'POST', '/billing/trial')).body).toMatchObject({ code: API_ERROR_CODE.TrialUsed })
  })

  it('tells the user on the last day, once, through the notifications that follow their own choices', async () => {
    expect((await call(DORA, 'POST', '/billing/trial')).status).toBe(200)

    await moveTrial(DORA, 20 * HOUR_MS)
    await app.get<BillingJobs>(BILLING_JOBS).run()
    await app.get<BillingJobs>(BILLING_JOBS).run()

    expect((await told(DORA)).filter((kind) => kind === 'account.trial_last_day')).toHaveLength(1)
    expect(await told(DORA)).not.toContain('account.trial_ending')
  })
})
