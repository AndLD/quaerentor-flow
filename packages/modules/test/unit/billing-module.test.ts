import { PAYMENT_MODE, PLAN_PERIOD } from '@quaerentor/contracts'
import {
  BillingModule,
  BUYING_SWITCH,
  BuyingSwitch,
  createBuyingSwitch,
  createPlanCatalog,
  createSubscriptions,
  NoPaymentGateway,
  PAYMENT_GATEWAY,
  PLAN_CATALOG,
  PlanCatalog,
  SALES_REQUESTS,
  PLAN_GRANTS,
  PlanGrants,
  PLAN_CHOICES,
  PlanChoices,
  TRIALS,
  Trials
} from '../../src/billing/index.js'
import { WEBHOOK_WARNINGS as WEBHOOK_WARNINGS_TOKEN } from '../../src/billing/interfaces/webhook.controller.js'
import type { Database } from '../../src/database/index.js'
import { UserLimits } from '../../src/plans/index.js'

const NOW = new Date('2027-01-09T10:00:00Z')

describe('the billing module (tasks 17.2, 17.3)', () => {
  const providers = Reflect.getMetadata('providers', BillingModule) as {
    provide: symbol
    useFactory: (...services: unknown[]) => unknown
  }[]
  const factory = (token: symbol): ((...services: unknown[]) => unknown) => {
    const found = providers.find(({ provide }) => provide === token)?.useFactory
    if (found === undefined) throw new Error('no such provider')
    return found
  }

  it('takes the gateway from the composition root, and makes the switch and the subscriptions over the store (task 17.3)', () => {
    expect(providers.some(({ provide }) => provide === PAYMENT_GATEWAY)).toBe(false)
    expect(factory(BUYING_SWITCH)).toBe(createBuyingSwitch)
    const clock = { now: () => NOW }
    const buying = createBuyingSwitch(
      {} as Database,
      { tagsOf: () => Promise.resolve([]), all: () => Promise.resolve([]) },
      clock,
      new NoPaymentGateway()
    )
    const subscriptions = createSubscriptions(
      {} as Database,
      new NoPaymentGateway(),
      Object.create(PlanCatalog.prototype) as PlanCatalog,
      buying,
      { mode: PAYMENT_MODE.Test, returnUrl: 'https://quaerentor.test/plans' },
      clock
    )
    // The live store tells the users of their plan through the notifier it is given; a store given none (the test store) tells nobody (17.8)
    const telling = createSubscriptions(
      {} as Database,
      new NoPaymentGateway(),
      Object.create(PlanCatalog.prototype) as PlanCatalog,
      buying,
      { mode: PAYMENT_MODE.Live, returnUrl: 'https://quaerentor.test/plans' },
      clock,
      null,
      {
        tell: () => Promise.resolve(),
        tellAdmins: () => Promise.resolve(),
        raise: () => Promise.resolve(),
        end: () => Promise.resolve(),
        tellOngoing: () => Promise.resolve(),
        settle: () => Promise.resolve()
      }
    )
    expect(telling.hasGateway).toBe(false)
    expect(buying).toBeInstanceOf(BuyingSwitch)
    expect(subscriptions.hasGateway).toBe(false)
    expect((factory(WEBHOOK_WARNINGS_TOKEN)() as { warn: unknown }).warn).toBeInstanceOf(Function)
  })

  it('makes the catalog over the store, the limits of the defaults and the gateway, and saves the limits where the page Defaults does', async () => {
    const upserts: unknown[] = []
    const database = {
      plan: {
        findMany: () =>
          Promise.resolve([
            { id: 'plus', name: 'Plus', position: 1, visible: true, updatedAt: NOW, prices: [] },
            { id: 'an-old-plan', name: 'Old', position: 2, visible: true, updatedAt: NOW, prices: [] }
          ])
      },
      serviceDefaults: {
        findUnique: () => Promise.resolve(null),
        upsert: (change: unknown) => {
          upserts.push(change)
          return Promise.resolve()
        }
      }
    } as unknown as Database
    const limits = new UserLimits(
      {
        recordOf: () => Promise.resolve(null),
        countBots: () => Promise.resolve(0),
        countRuns: () => Promise.resolve(0),
        saveOverride: () => Promise.resolve(true)
      },
      { now: () => NOW }
    )
    const catalog = createPlanCatalog(database, limits, new NoPaymentGateway(), { now: () => NOW })

    const { plans } = await catalog.listPublic()
    // A plan the code does not know reads as the default plan's limits, so that no row of the table can break the list
    expect(plans.map(({ id, limits: each }) => [id, each.bots])).toEqual([
      ['plus', 2],
      ['an-old-plan', 1]
    ])
    expect(await catalog.currentPrice('plus', PLAN_PERIOD.Month)).toBeNull()
    const saved = await catalog.changeLimits('plus', {
      ...(plans[0]?.limits as never as Record<string, number>),
      bots: 9
    } as never)
    expect(saved.ok).toBe(true)
    expect(upserts).toMatchObject([{ create: { planLimits: { plus: { bots: 9 } }, updatedAt: NOW } }])
    expect(factory(PLAN_CATALOG)).toBe(createPlanCatalog)
  })

  it('makes the requests of Contact sales and the plans given over the store', async () => {
    const created: unknown[] = []
    const database = {
      salesRequest: {
        count: () => Promise.resolve(0),
        create: (made: unknown) => {
          created.push(made)
          return Promise.resolve()
        }
      },
      plan: {
        findMany: () =>
          Promise.resolve([
            { id: 'custom', name: 'Contact sales', position: 1, visible: false, updatedAt: NOW, prices: [] }
          ])
      }
    } as unknown as Database
    const requests = factory(SALES_REQUESTS)(database, { now: () => NOW }) as {
      send(form: unknown): Promise<{ ok: boolean }>
    }
    const catalog = createPlanCatalog(
      database,
      new UserLimits({} as never, { now: () => NOW }),
      new NoPaymentGateway(),
      {
        now: () => NOW
      }
    )
    const grants = factory(PLAN_GRANTS)(database, catalog, { now: () => NOW })

    expect((await requests.send({ name: 'Dana', email: 'dana@example.org', message: 'Hi' })).ok).toBe(true)
    expect(created).toHaveLength(1)
    expect(grants).toBeInstanceOf(PlanGrants)
  })

  it('makes what stays active when a plan shrinks, and the trials that ask for it at their end (task 17.9)', () => {
    const limits = Object.create(UserLimits.prototype) as UserLimits
    const notifier = { tell: () => Promise.resolve() }
    const clock = { now: () => NOW }
    const log = { error: () => undefined }

    const choices = factory(PLAN_CHOICES)({}, limits, {}, notifier, clock, log)
    const trials = factory(TRIALS)({}, {}, notifier, choices, clock)

    expect(choices).toBeInstanceOf(PlanChoices)
    expect(trials).toBeInstanceOf(Trials)
  })
})
