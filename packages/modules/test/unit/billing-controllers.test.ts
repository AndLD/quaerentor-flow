import {
  BadGatewayException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException
} from '@nestjs/common'
import { API_ERROR_CODE, AUDIT_ACTION, AUDIT_TARGET, BUYING, billingQueue, PERMISSION } from '@quaerentor/contracts'
import type { JobQueue } from '@quaerentor/kernel'
import { requiredOf } from '../../src/access/index.js'
import { auditedOf } from '../../src/access/interfaces/audited.js'
import type { Sessions, User } from '../../src/accounts/index.js'
import { BuyingSwitch } from '../../src/billing/application/buying-switch.js'
import type { SubscriptionComparison } from '../../src/billing/application/subscription-comparison.js'
import { EventRefused } from '../../src/billing/application/payment-gateway.js'
import type { PlanChoices } from '../../src/billing/application/plan-choices.js'
import type { PlanGrants } from '../../src/billing/application/plan-grants.js'
import type { TestPayments } from '../../src/billing/application/test-payments.js'
import type { Trials } from '../../src/billing/application/trials.js'
import {
  BILLING_REFUSAL,
  type BillingRefusal,
  type Subscriptions
} from '../../src/billing/application/subscriptions.js'
import { FakePaymentGateway } from '../../src/billing/infrastructure/fake-gateway.js'
import { BillingJobs } from '../../src/billing/interfaces/billing.consumer.js'
import { BillingController } from '../../src/billing/interfaces/billing.controller.js'
import { AdminBuyingController } from '../../src/billing/interfaces/buying-admin.controller.js'
import { AdminComparisonController } from '../../src/billing/interfaces/comparison-admin.controller.js'
import { WebhookController } from '../../src/billing/interfaces/webhook.controller.js'
import { isMaintenanceExempt } from '../../src/nest/index.js'
import { MemoryBilling } from '../support/memory-billing.js'

const ANN = { id: '00000000-0000-4000-8000-00000000000a', email: 'ann@example.com', access: 'active' } as User
const refused = (error: BillingRefusal): Promise<{ ok: false; error: BillingRefusal }> =>
  Promise.resolve({ ok: false as const, error })

/** The ending of the tests of the admins who may test no more, which finds none. */
const TESTS_ENDED = { endWithoutPermission: (): Promise<number> => Promise.resolve(0) } as unknown as TestPayments

/** What the job only noted. */
const warned: string[] = []

/** Subscriptions whose every answer a test sets. */
function subscriptionsThat(answers: Partial<Record<keyof Subscriptions, unknown>>): Subscriptions {
  return answers as unknown as Subscriptions
}

describe('the routes of the subscriptions (task 17.3)', () => {
  it.each([
    [BILLING_REFUSAL.BuyingClosed, ForbiddenException, API_ERROR_CODE.BuyingClosed],
    [BILLING_REFUSAL.SubscriptionExists, ConflictException, API_ERROR_CODE.SubscriptionExists],
    [BILLING_REFUSAL.Busy, ConflictException, API_ERROR_CODE.SubscriptionBusy],
    [BILLING_REFUSAL.PlanGiven, ConflictException, API_ERROR_CODE.PlanGiven],
    [BILLING_REFUSAL.GatewayRefused, BadGatewayException, API_ERROR_CODE.GatewayRefused],
    [BILLING_REFUSAL.NotFound, NotFoundException, undefined]
  ])('tell %s as its status and code', async (refusal, type, code) => {
    const controller = new BillingController(
      subscriptionsThat({
        startCheckout: () => refused(refusal),
        change: () => refused(refusal),
        cancel: () => refused(refusal)
      }),
      Object.create(null) as Sessions
    )

    for (const call of [
      controller.checkout(ANN, { planId: 'plus', period: 'month' }),
      controller.change(ANN, { planId: 'plus', period: 'month' }),
      controller.cancel(ANN)
    ]) {
      const error: unknown = await Promise.resolve(call).catch((thrown: unknown) => thrown)
      expect(error).toBeInstanceOf(type)
      if (code !== undefined) expect((error as { getResponse: () => unknown }).getResponse()).toMatchObject({ code })
    }
  })

  it('answers what the subscriptions answer, and asks whether buying is open for an active user only', async () => {
    const asked: (string | null)[] = []
    const sessionOf = (user: User | null): Sessions => ({ userOf: () => Promise.resolve(user) }) as unknown as Sessions
    const subscriptions = subscriptionsThat({
      buyingStatus: (userId: string | null) => {
        asked.push(userId)
        return Promise.resolve({ open: userId !== null, unpaidRegions: [] })
      },
      startCheckout: () => Promise.resolve({ ok: true, value: { url: 'https://pay.test/1' } }),
      mine: () => Promise.resolve({ subscription: null, given: null }),
      customerPage: () => Promise.resolve({ ok: true, value: { url: 'https://pay.test/customer' } })
    })

    expect(await new BillingController(subscriptions, sessionOf(ANN)).buying({ headers: {} })).toMatchObject({
      open: true
    })
    await new BillingController(subscriptions, sessionOf({ ...ANN, access: 'waiting' })).buying({
      headers: {}
    })
    const failing = { userOf: () => Promise.reject(new Error('down')) } as unknown as Sessions
    await new BillingController(subscriptions, failing).buying({ headers: {} })
    expect(asked).toEqual([ANN.id, null, null])
    const controller = new BillingController(subscriptions, sessionOf(ANN))
    expect(await controller.checkout(ANN, { planId: 'plus', period: 'month' })).toEqual({ url: 'https://pay.test/1' })
    expect(await controller.mine(ANN)).toEqual({ subscription: null, given: null })
    expect(await controller.customerPage(ANN)).toEqual({ url: 'https://pay.test/customer' })
  })
})

describe('the route of the webhook (task 17.3)', () => {
  const clock = { now: () => new Date('2027-01-10T12:00:00Z') }

  it('is reached during the maintenance mode', () => {
    expect(isMaintenanceExempt(WebhookController, Reflect.get(WebhookController.prototype, 'receive') as object)).toBe(
      true
    )
  })

  it('is not there with no gateway, refuses a call with no raw body or a wrong signature, and stores and hands on the rest', async () => {
    const warnings: string[] = []
    const handled: string[] = []
    const fake = new FakePaymentGateway(clock, 'secret')
    const receive = (key = { gateway: 'fake', id: 'evt_1' }): object => ({
      hasGateway: true,
      receive: (body: Buffer, headers: Record<string, string | undefined>) => {
        // The signature alone is checked here: the body of this test is no event
        if (headers['fake-signature'] !== fake.sign(body))
          return Promise.reject(new EventRefused('the signature does not hold'))
        return Promise.resolve(key)
      },
      handle: ({ id }: { id: string }) => {
        handled.push(id)
        return id === 'evt_bad' ? Promise.reject(new Error('lost')) : Promise.resolve(null)
      }
    })
    const webhook = (answers: object): WebhookController =>
      new WebhookController(subscriptionsThat(answers), subscriptionsThat({ hasGateway: false }), {
        warn: (message: string) => void warnings.push(message)
      })
    const request = (rawBody: Buffer | undefined, headers: Record<string, string | string[]> = {}): never =>
      ({ rawBody, headers }) as never

    expect(() => webhook({ hasGateway: false }).receive(request(Buffer.from('{}')))).toThrow(
      ServiceUnavailableException
    )
    expect(() => webhook(receive()).receive(request(undefined))).toThrow(UnauthorizedException)
    await expect(
      webhook(receive()).receive(request(Buffer.from('{}'), { 'fake-signature': ['a', 'b'] }))
    ).rejects.toBeInstanceOf(UnauthorizedException)
    await expect(
      webhook({ hasGateway: true, receive: () => Promise.reject(new Error('store down')) }).receive(
        request(Buffer.from('{}'))
      )
    ).rejects.toThrow('store down')

    const body = Buffer.from('{"any":"body"}')
    expect(await webhook(receive()).receive(request(body, { 'fake-signature': fake.sign(body) }))).toEqual({
      received: true
    })
    expect(
      await webhook(receive({ gateway: 'fake', id: 'evt_bad' })).receive(
        request(body, { 'fake-signature': fake.sign(body) })
      )
    ).toEqual({ received: true })
    await new Promise((resolve) => setImmediate(resolve))
    await new Promise((resolve) => setImmediate(resolve))
    expect(handled).toEqual(['evt_1', 'evt_bad'])
    expect(warnings).toEqual(['The event evt_bad of fake was not handled: lost'])
  })
})

describe('the admin route of the switch of buying (task 17.3)', () => {
  const tags = {
    tagsOf: () => Promise.resolve([]),
    all: () => Promise.resolve([{ id: '00000000-0000-4000-8000-0000000000e1', title: 'Early' } as never])
  }

  it('sets the switch, refuses a tag that is not there with 404, and is audited with the setting', async () => {
    const controller = new AdminBuyingController(
      new BuyingSwitch(new MemoryBilling(), tags, { now: () => new Date(0) }, true)
    )

    expect((await controller.read()).position).toBe(BUYING.Closed)
    expect((await controller.set({ position: BUYING.Everyone, tagId: null }, ANN)).position).toBe(BUYING.Everyone)
    await expect(
      controller.set({ position: BUYING.Tagged, tagId: '00000000-0000-4000-8000-0000000000ff' }, ANN)
    ).rejects.toBeInstanceOf(NotFoundException)
    const audited = auditedOf(Reflect.get(AdminBuyingController.prototype, 'set'))
    expect(audited?.action).toBe(AUDIT_ACTION.BuyingSet)
    expect(
      audited?.of({ params: {}, body: { position: BUYING.Closed, tagId: null }, answer: undefined, note: {} })
    ).toEqual({
      type: AUDIT_TARGET.Buying,
      id: null,
      change: { position: BUYING.Closed, tagId: null }
    })
  })
})

describe('the job of the billing (tasks 17.3 and 17.12)', () => {
  it('is scheduled every five minutes and once a day, and each task runs its own work', async () => {
    const scheduled: unknown[] = []
    let run: ((delivery: { payload: { task: string } }) => Promise<void>) | undefined
    const queue = {
      schedule: (...args: unknown[]) => Promise.resolve(void scheduled.push(args)),
      consume: (_queue: unknown, handler: typeof run) => {
        run = handler
        return Promise.resolve()
      }
    } as unknown as JobQueue
    const done: string[] = []
    const settling = (store: string): Subscriptions =>
      subscriptionsThat({
        settle: () => {
          done.push(`settle ${store}`)
          return Promise.resolve()
        }
      })
    const jobs = new BillingJobs(
      queue,
      settling('live'),
      settling('test'),
      { endOverdue: () => Promise.resolve(0) } as unknown as PlanGrants,
      { settle: () => Promise.resolve() } as unknown as Trials,
      { settle: () => Promise.resolve() } as unknown as PlanChoices,
      {
        compareAll: () => {
          done.push('compare live')
          return Promise.resolve(null)
        }
      } as unknown as SubscriptionComparison,
      {
        compareAll: () => {
          done.push('compare test')
          return Promise.resolve(null)
        }
      } as unknown as SubscriptionComparison,
      TESTS_ENDED,
      { warn: (message: string) => void warned.push(message) }
    )

    await jobs.schedule()
    await jobs.onApplicationBootstrap()
    await run?.({ payload: { task: 'settle' } })
    await run?.({ payload: { task: 'compare' } })

    expect(scheduled).toEqual([
      [billingQueue, 'settle', { cron: '*/5 * * * *', timeZone: 'UTC' }, { task: 'settle' }],
      [billingQueue, 'compare', { cron: '47 2 * * *', timeZone: 'UTC' }, { task: 'compare' }]
    ])
    // The live store and the test store, each in its turn (17.15)
    expect(done).toEqual(['settle live', 'settle test', 'compare test', 'compare live'])
  })
})

describe('the daily comparison of both stores (tasks 17.12, 17.15)', () => {
  it('notes a failure of the test store’s comparison and still compares the live store, so that a retry never compares it twice', async () => {
    let run: ((delivery: { payload: { task: string } }) => Promise<void>) | undefined
    const queue = {
      consume: (_queue: unknown, handler: typeof run) => {
        run = handler
        return Promise.resolve()
      }
    } as unknown as JobQueue
    const compared: string[] = []
    const jobs = new BillingJobs(
      queue,
      subscriptionsThat({}),
      subscriptionsThat({}),
      {} as unknown as PlanGrants,
      {} as unknown as Trials,
      {} as unknown as PlanChoices,
      {
        compareAll: () => {
          compared.push('live')
          return Promise.resolve(null)
        }
      } as unknown as SubscriptionComparison,
      { compareAll: () => Promise.reject(new Error('the test store is away')) } as unknown as SubscriptionComparison,
      TESTS_ENDED,
      { warn: (message: string) => void warned.push(message) }
    )
    await jobs.onApplicationBootstrap()

    await run?.({ payload: { task: 'compare' } })
    expect(compared).toEqual(['live'])
    expect(warned).toContain('The test store was not compared: the test store is away')
  })

  it('compares the test store even when the live store’s comparison failed, and fails the run after', async () => {
    let run: ((delivery: { payload: { task: string } }) => Promise<void>) | undefined
    const queue = {
      consume: (_queue: unknown, handler: typeof run) => {
        run = handler
        return Promise.resolve()
      }
    } as unknown as JobQueue
    const compared: string[] = []
    const jobs = new BillingJobs(
      queue,
      subscriptionsThat({}),
      subscriptionsThat({}),
      {} as unknown as PlanGrants,
      {} as unknown as Trials,
      {} as unknown as PlanChoices,
      { compareAll: () => Promise.reject(new Error('the live store is away')) } as unknown as SubscriptionComparison,
      {
        compareAll: () => {
          compared.push('test')
          return Promise.resolve(null)
        }
      } as unknown as SubscriptionComparison,
      TESTS_ENDED,
      { warn: (message: string) => void warned.push(message) }
    )
    await jobs.onApplicationBootstrap()

    await expect(run?.({ payload: { task: 'compare' } })).rejects.toThrow('the live store is away')
    expect(compared).toEqual(['test'])
  })
})

describe('the comparison of one user’s subscriptions for an admin (task 17.12)', () => {
  const report = { checked: 1, repaired: 1, serviceOnly: 0, gatewayOnly: 0, unreached: 0 }
  const controllerOf = (comparison: Partial<Record<'available' | 'compareUser', unknown>>): AdminComparisonController =>
    new AdminComparisonController(comparison as unknown as SubscriptionComparison)

  it('needs the permission to manage buying, is a line of the audit log, and answers the report', async () => {
    const controller = controllerOf({ available: true, compareUser: () => Promise.resolve(report) })

    expect(requiredOf(AdminComparisonController, Reflect.get(AdminComparisonController.prototype, 'compare'))).toEqual([
      PERMISSION.BuyingManage
    ])
    expect(await controller.compare(ANN.id)).toEqual(report)
    const audited = auditedOf(Reflect.get(AdminComparisonController.prototype, 'compare'))
    expect(audited?.action).toBe(AUDIT_ACTION.BillingCompare)
    expect(audited?.of({ params: { userId: ANN.id }, body: undefined, answer: undefined, note: {} })).toEqual({
      type: AUDIT_TARGET.User,
      id: ANN.id,
      change: {}
    })
    expect(audited?.of({ params: {}, body: undefined, answer: undefined, note: {} })).toMatchObject({ id: null })
  })

  it('is 503 while no gateway is set, and 409 while a pass runs', async () => {
    await expect(controllerOf({ available: false }).compare(ANN.id)).rejects.toBeInstanceOf(ServiceUnavailableException)
    await expect(
      controllerOf({ available: true, compareUser: () => Promise.resolve(null) }).compare(ANN.id)
    ).rejects.toBeInstanceOf(ConflictException)
  })

  it('ends the plans given and the trials whose end came and settles the subscriptions, and one that fails does not hold the other back', async () => {
    let run: ((delivery: { payload: { task: string } }) => Promise<void>) | undefined
    const queue = {
      consume: (_queue: unknown, handler: typeof run) => {
        run = handler
        return Promise.resolve()
      }
    } as unknown as JobQueue
    const steps: string[] = []
    const jobs = new BillingJobs(
      queue,
      subscriptionsThat({
        settle: () => {
          steps.push('settle')
          return Promise.resolve()
        }
      }),
      subscriptionsThat({
        settle: () => {
          steps.push('settle the test store')
          return Promise.reject(new Error('the test store is away'))
        }
      }),
      {
        endOverdue: () => {
          steps.push('grants')
          return Promise.reject(new Error('the store is away'))
        }
      } as unknown as PlanGrants,
      {
        settle: () => {
          steps.push('trials')
          return Promise.resolve()
        }
      } as unknown as Trials,
      {
        settle: () => {
          steps.push('choices')
          return Promise.resolve()
        }
      } as unknown as PlanChoices,
      {} as unknown as SubscriptionComparison,
      {} as unknown as SubscriptionComparison,
      TESTS_ENDED,
      { warn: (message: string) => void warned.push(message) }
    )

    await jobs.onApplicationBootstrap()

    await expect(run?.({ payload: { task: 'settle' } })).rejects.toThrow('the store is away')
    expect(steps).toEqual(['grants', 'trials', 'settle', 'settle the test store', 'choices'])
  })
})
