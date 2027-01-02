import type { INestApplication } from '@nestjs/common'
import {
  adminPromoCodesSchema,
  API_ERROR_CODE,
  AUDIT_ACTION,
  auditListSchema,
  BUYING,
  checkedPromoCodeSchema,
  PAYMENT_MODE,
  PERMISSION,
  PROMO_KIND,
  PROMO_SPAN,
  roleSchema
} from '@quaerentor/contracts'
import { ACCESS_CONTROL, type AccessControl } from '@quaerentor/modules/access'
import { CreemGateway, NoPaymentGateway } from '@quaerentor/modules/billing'
import type { Database } from '@quaerentor/modules/database'
import { InMemoryJobQueue } from '@quaerentor/modules/queue'
import { createApp } from '../../src/create-app.js'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { type CreemDelivery, CreemStub } from '../../../../packages/modules/test/support/creem-stub.js'
import { testServices } from '../support/services.js'
import { signedIn, signedInWithSecondFactor, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { createTestDatabase } from './support/test-database.js'

// The promo codes through the API's routes, with Creem's adapter and the payloads of its documentation (NOT RECORDED, as in billing.test.ts) (task 17.5).

const SECRET = 'whsec_promo_test'

describe("the API's promo codes (task 17.5)", () => {
  let app: INestApplication
  let url: string
  let database: Database
  let drop: () => Promise<void>
  const cognito = new CognitoStub()
  const queue = new InMemoryJobQueue()
  const creem = new CreemStub(SECRET, undefined, 'live')
  let OWNER: SignedInUser
  let PROMOTER: SignedInUser
  let OTHER_ADMIN: SignedInUser
  const buyers: SignedInUser[] = []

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

  const post = async ({ body, headers }: Pick<CreemDelivery, 'body' | 'headers'>): Promise<number> =>
    (
      await fetch(`${url}/api/billing/webhook`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...headers },
        body
      })
    ).status

  async function settled(): Promise<void> {
    for (let tries = 0; tries < 100; tries++) {
      if ((await database.billingEvent.count({ where: { handledAt: null } })) === 0) return
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
    throw new Error('An event was not handled')
  }

  async function adminWith(email: string, permissions: string[]): Promise<SignedInUser> {
    const user = await signedInWithSecondFactor(url, cognito, email)
    const role = roleSchema.parse(
      (await call(OWNER, 'POST', '/admin/roles', { name: `role of ${email}`, permissions })).body
    )
    expect((await call(OWNER, 'PUT', `/admin/admins/${user.id}/roles/${role.id}`)).status).toBe(200)
    return user
  }

  const newCode = (change: Record<string, unknown> = {}): Record<string, unknown> => ({
    code: 'SPRING',
    kind: PROMO_KIND.Percent,
    value: 50,
    span: PROMO_SPAN.First,
    payments: null,
    expiresAt: null,
    maxUses: null,
    note: '',
    ...change
  })
  const make = async (change: Record<string, unknown> = {}): Promise<string> => {
    const made = await call(PROMOTER, 'POST', '/admin/promo-codes', newCode(change))
    expect(made.status).toBe(200)
    return (made.body as { code: { id: string } }).code.id
  }
  const checkout = (
    user: SignedInUser,
    promoCode?: string,
    planId = 'plus'
  ): Promise<{ status: number; body: unknown }> =>
    call(user, 'POST', '/billing/checkout', { planId, period: 'month', ...(promoCode !== undefined && { promoCode }) })
  const lastCheckoutId = (): string => [...creem.checkouts.values()].at(-1)?.request_id ?? ''

  beforeAll(async () => {
    const test = await createTestDatabase('api_promo')
    database = test.database
    drop = test.drop
    await cognito.start()
    const gateway = new CreemGateway(
      { environment: PAYMENT_MODE.Live, apiKey: 'creem_live_api', webhookSecret: SECRET, apiUrl: 'https://creem.stub' },
      creem.send
    )
    app = await createApp(
      { logger: false },
      testServices({
        database,
        identity: stubIdentity(cognito),
        queue,
        gateways: { live: gateway, test: new NoPaymentGateway() }
      })
    )
    await app.listen(0)
    url = await app.getUrl()
    OWNER = await signedInWithSecondFactor(url, cognito, 'owner@example.com')
    expect((await app.get<AccessControl>(ACCESS_CONTROL).firstSuperAdmin('owner@example.com')).ok).toBe(true)
    PROMOTER = await adminWith('promoter@example.com', [PERMISSION.PromosManage])
    OTHER_ADMIN = await adminWith('seller@example.com', [PERMISSION.BuyingManage, PERMISSION.PlansManage])
    expect(
      (await call(OTHER_ADMIN, 'PUT', '/admin/billing/buying', { position: BUYING.Everyone, tagId: null })).status
    ).toBe(200)
    for (const name of ['ann', 'bob', 'cat', 'dan', 'eve', 'fay', 'gus']) {
      buyers.push(await signedIn(url, cognito, `${name}@example.com`))
    }
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('lets only promos.manage make, list and change codes, each making and change a line of the audit log', async () => {
    const [ANN] = buyers as [SignedInUser]
    expect((await call(ANN, 'POST', '/admin/promo-codes', newCode())).status).toBe(403)
    expect((await call(null, 'GET', '/admin/promo-codes')).status).toBe(401)
    expect((await call(OTHER_ADMIN, 'GET', '/admin/promo-codes')).status).toBe(403)

    const id = await make({ note: 'the newsletter of January' })
    const listed = adminPromoCodesSchema.parse((await call(PROMOTER, 'GET', '/admin/promo-codes')).body)
    expect(listed.codes).toMatchObject([
      { id, code: 'SPRING', state: 'active', uses: 0, reserved: 0, createdBy: { email: 'promoter@example.com' } }
    ])
    const twice = await call(PROMOTER, 'POST', '/admin/promo-codes', newCode({ code: 'spring' }))
    expect(twice.status).toBe(409)
    expect(twice.body).toMatchObject({ code: API_ERROR_CODE.PromoCodeExists })

    const changed = await call(PROMOTER, 'PUT', `/admin/promo-codes/${id}`, { active: false })
    expect(changed.body).toMatchObject({ code: { active: false, state: 'disabled' } })
    expect((await call(PROMOTER, 'PUT', `/admin/promo-codes/${id}`, { active: true })).status).toBe(200)
    expect(
      (await call(PROMOTER, 'PUT', `/admin/promo-codes/00000000-0000-4000-8000-0000000000ff`, { active: true })).status
    ).toBe(404)
    expect((await call(PROMOTER, 'PUT', `/admin/promo-codes/${id}`, {})).status).toBe(400)
    // The discount never changes, and what is not a code of the service is not taken
    expect((await call(PROMOTER, 'PUT', `/admin/promo-codes/${id}`, { value: 99 })).status).toBe(400)
    expect((await call(PROMOTER, 'POST', '/admin/promo-codes', newCode({ code: 'no spaces', value: 5 }))).status).toBe(
      400
    )
    expect((await call(PROMOTER, 'POST', '/admin/promo-codes', newCode({ code: 'BIG', value: 101 }))).status).toBe(400)
    expect(
      (await call(PROMOTER, 'POST', '/admin/promo-codes', newCode({ code: 'SPAN', span: PROMO_SPAN.Payments }))).status
    ).toBe(400)

    const log = auditListSchema.parse((await call(OWNER, 'POST', '/admin/audit/search', {})).body)
    const actions = log.entries.map(({ action }) => action)
    expect(actions).toEqual(expect.arrayContaining([AUDIT_ACTION.PromoCodeCreate, AUDIT_ACTION.PromoCodeChange]))
    expect(log.entries.find(({ action }) => action === AUDIT_ACTION.PromoCodeChange)).toMatchObject({
      target: { type: 'promo_code', id },
      change: { active: true }
    })
  })

  it('tells a signed-in user what a code does to a price, with the payment cut at the lowest price the gateway takes', async () => {
    const [ANN] = buyers as [SignedInUser]
    await make({ code: 'FREEMONTH', kind: PROMO_KIND.Months, value: 1 })
    const checked = await call(ANN, 'POST', '/billing/promo-code', {
      planId: 'plus',
      period: 'month',
      code: ' spring '
    })
    expect(checkedPromoCodeSchema.parse(checked.body)).toEqual({
      kind: 'percent',
      value: 50,
      price: { priceCents: 300, payCents: 150, payments: 1, cut: false }
    })
    const free = await call(ANN, 'POST', '/billing/promo-code', { planId: 'plus', period: 'month', code: 'freemonth' })
    expect(checkedPromoCodeSchema.parse(free.body).price).toEqual({
      priceCents: 300,
      payCents: 100,
      payments: 1,
      cut: true
    })
    expect(
      (await call(null, 'POST', '/billing/promo-code', { planId: 'plus', period: 'month', code: 'SPRING' })).status
    ).toBe(401)
    expect(
      (await call(ANN, 'POST', '/billing/promo-code', { planId: 'gold', period: 'month', code: 'SPRING' })).status
    ).toBe(404)
    expect(creem.discounts.size).toBe(0)
  })

  it('makes the gateway a discount of its own for the checkout, that the service did not name, and counts the use when the payment is confirmed', async () => {
    const [, BOB] = buyers as [SignedInUser, SignedInUser]
    await make({ code: 'YEARHALF', kind: PROMO_KIND.Amount, value: 100, span: PROMO_SPAN.Payments, payments: 3 })
    const answer = await call(BOB, 'POST', '/billing/checkout', {
      planId: 'plus',
      period: 'month',
      promoCode: 'yearhalf'
    })
    expect(answer.status).toBe(200)
    const [discount] = [...creem.discounts.values()].slice(-1)
    expect(discount).toMatchObject({
      type: 'fixed',
      amount: 100,
      duration: 'repeating',
      duration_in_months: 3,
      max_redemptions: 1,
      applies_to_products: ['prod_plus_monthly']
    })
    // The gateway's code is random, is not the service's, and is the one the checkout carries
    expect(discount?.code).not.toMatch(/YEARHALF/i)
    expect([...creem.checkouts.values()].at(-1)?.discount_code).toBe(discount?.code)
    const held = await database.promoUse.findUniqueOrThrow({ where: { id: lastCheckoutId() } })
    expect(held).toMatchObject({ state: 'reserved', mode: null })

    expect(await post(creem.pay(lastCheckoutId()))).toBe(200)
    await settled()
    const used = await database.promoUse.findUniqueOrThrow({ where: { id: lastCheckoutId() } })
    expect(used).toMatchObject({ state: 'used', mode: 'live', userId: BOB.id })
    const listed = adminPromoCodesSchema.parse((await call(PROMOTER, 'GET', '/admin/promo-codes')).body)
    expect(listed.codes.find(({ code }) => code === 'YEARHALF')).toMatchObject({ uses: 1, reserved: 0 })
  })

  it('keeps the plan of a discounted subscription until the discount ends: changing it is refused, cancelling is not', async () => {
    const [, BOB] = buyers as [SignedInUser, SignedInUser]
    const refused = await call(BOB, 'PUT', '/billing/subscription', { planId: 'pro', period: 'month' })
    expect(refused.status).toBe(409)
    expect(refused.body).toMatchObject({ code: API_ERROR_CODE.DiscountActive })
    expect((await call(BOB, 'DELETE', '/billing/subscription')).status).toBe(200)
    expect(creem.calls.filter(({ path }) => path.endsWith('/upgrade'))).toEqual([])
  })

  it('refuses a code that does not work alike, asks the gateway for nothing then, and tells a user who used a code that they did', async () => {
    const [ANN, , CAT] = buyers as [SignedInUser, SignedInUser, SignedInUser]
    const id = await make({ code: 'OFFCODE' })
    await call(PROMOTER, 'PUT', `/admin/promo-codes/${id}`, { active: false })
    await make({ code: 'GONE', expiresAt: '2020-01-01T00:00:00.000Z' })
    const unknown = await checkout(ANN, 'NOSUCH')
    const off = await checkout(ANN, 'OFFCODE')
    const gone = await checkout(ANN, 'GONE')
    for (const refused of [unknown, off, gone]) {
      expect(refused.status).toBe(404)
      expect(refused.body).toMatchObject({
        code: API_ERROR_CODE.PromoCodeInvalid,
        message: 'This promo code does not work'
      })
    }
    expect(JSON.stringify(off.body)).toBe(JSON.stringify(unknown.body))
    const before = creem.discounts.size
    expect(before).toBe(1)
    // A user who used a code is told so, by the check and by the checkout
    await make({ code: 'ONE' })
    expect((await checkout(CAT, 'ONE')).status).toBe(200)
    expect(await post(creem.pay(lastCheckoutId()))).toBe(200)
    await settled()
    expect(creem.discounts.size).toBe(before + 1)
    const used = await call(CAT, 'POST', '/billing/promo-code', { planId: 'plus', period: 'month', code: 'one' })
    expect(used.status).toBe(409)
    expect(used.body).toMatchObject({ code: API_ERROR_CODE.PromoCodeUsed })
  })

  it('gives the last use of a code to one of two checkouts made at the same moment', async () => {
    const [, , , DAN, EVE] = buyers as [SignedInUser, SignedInUser, SignedInUser, SignedInUser, SignedInUser]
    await make({ code: 'LASTONE', maxUses: 1 })
    const [first, second] = await Promise.all([checkout(DAN, 'LASTONE'), checkout(EVE, 'LASTONE')])
    expect([first.status, second.status].sort()).toEqual([200, 404])
    const rows = await database.promoUse.findMany({ where: { code: { code: 'LASTONE' } } })
    expect(rows).toHaveLength(1)
  })

  it('stops looking at the codes of a user who guessed wrong too often', async () => {
    const [, , , , , FAY] = buyers as [
      SignedInUser,
      SignedInUser,
      SignedInUser,
      SignedInUser,
      SignedInUser,
      SignedInUser
    ]
    for (let each = 0; each < 5; each += 1) {
      expect(
        (
          await call(FAY, 'POST', '/billing/promo-code', {
            planId: 'plus',
            period: 'month',
            code: `GUESS${String(each)}`
          })
        ).status
      ).toBe(404)
    }
    const stopped = await call(FAY, 'POST', '/billing/promo-code', { planId: 'plus', period: 'month', code: 'SPRING' })
    expect(stopped.status).toBe(429)
    expect(stopped.body).toMatchObject({ code: API_ERROR_CODE.TooManyAttempts })
    expect((await checkout(FAY, 'SPRING')).status).toBe(429)
    // The checkout with no code is not held back
    expect((await checkout(FAY)).status).toBe(200)
  })
})
