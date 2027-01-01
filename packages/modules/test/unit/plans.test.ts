import { NO_COPIES } from '../support/no-copies.js'
import { NO_IMAGES } from '../support/no-images.js'
import { NO_GIFTS, NO_MANAGER_NOTICES } from '../support/manager-fakes.js'
import { RequestSecrets } from '../../src/bots/application/request-secrets.js'
import { MemoryRequestSecrets } from '../support/memory-request-secrets.js'
import type { CreateBot } from '@quaerentor/contracts'
import { failed, succeeded } from '@quaerentor/kernel'
import { BotSchedules } from '../../src/bots/application/bot-schedules.js'
import { DestinationTokens } from '../../src/bots/application/destination-tokens.js'
import { Bots } from '../../src/bots/index.js'
import type { NewBotSchedule } from '../../src/bots/application/bots.js'
import { BotsController } from '../../src/bots/interfaces/bots.controller.js'
import { InMemoryJobQueue } from '../../src/queue/index.js'
import type { LimitStore, PlanRecord } from '../../src/plans/application/limit-store.js'
import { OVERRIDE_FAILURE, UserLimits } from '../../src/plans/application/user-limits.js'
import { testsPerDayOf } from '../../src/search/application/data-request-tests.js'
import { PlansController } from '../../src/plans/interfaces/plans.controller.js'
import {
  atMost,
  breachedLimit,
  breachedLimits,
  DEFAULT_PLAN,
  exceeds,
  larger,
  leftOf,
  reached,
  LIMIT,
  type LimitOverride,
  PLANS,
  rollingWindowStart
} from '../../src/plans/index.js'
import { UNLIMITED } from '../../src/plans/domain/limit.js'
import { effectiveLimits, isPaidPlan, type Limits, planOf } from '../../src/plans/domain/plan.js'
import { usageOf } from '../../src/plans/domain/usage.js'
import { MemoryBots } from '../support/memory-bots.js'
import { MemoryTokens } from '../support/memory-tokens.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { NO_BOT_DRAFTS } from '../support/no-bot-drafts.js'

const FREE = PLANS.free
const ANN = {
  id: '00000000-0000-4000-8000-00000000000a',
  email: 'ann@example.com',
  name: null,
  avatarKey: null,
  language: 'uk',
  timeZone: 'Europe/Kyiv',
  access: 'active' as const,
  googleOff: false,
  onboardingDone: false,
  tourDone: false,
  eraseAt: null,
  createdAt: new Date(0)
}
const at = new Date('2026-12-12T10:00:00Z')
const HOUR = 60 * 60 * 1000

/** The configuration of a bot with `topics` topics, the first of which holds `fixed` fixed items, kept for `days` days. */
const shaped = (topics: number, fixed: number, retention = { enabled: false, days: 3 }): typeof ownerConfiguration => {
  const [first, ...rest] = ownerConfiguration.topics
  if (first === undefined) throw new Error('the owner configuration has topics')
  const [item] = first.fixedItems
  if (item === undefined) throw new Error('the first topic has a fixed item')
  const fixedItems = Array.from({ length: fixed }, () => item)
  return {
    ...ownerConfiguration,
    topics: [{ ...first, fixedItems }, ...rest].slice(0, topics),
    retention
  }
}

describe("a plan's limits", () => {
  it('are the Free plan’s for a user who pays nothing, and the plan of an id no plan has', () => {
    expect(FREE).toEqual({
      bots: 1,
      topicsPerBot: 2,
      runsPer24Hours: 2,
      fixedItemsPerBot: 0,
      retentionDays: 14,
      dataRequestTestsPerDay: 20,
      sentenceLength: 500,
      guestsPerBot: 1
    })
    expect(DEFAULT_PLAN).toBe('free')
    expect(planOf('free')).toBe('free')
    expect(planOf('gone')).toBe(DEFAULT_PLAN)
    expect(effectiveLimits(DEFAULT_PLAN, {})).toEqual(FREE)
  })

  it('are raised by an override, each limit by itself, and never lowered by one', () => {
    expect(effectiveLimits('free', { bots: 3, runsPer24Hours: 10 })).toEqual({ ...FREE, bots: 3, runsPer24Hours: 10 })
    expect(effectiveLimits('free', { bots: 0, retentionDays: 1 })).toEqual(FREE)
  })

  it('are unlimited where an override says so, which no number or plan lowers, and one limit by itself', () => {
    expect(effectiveLimits('free', { bots: 'unlimited', runsPer24Hours: 4 })).toEqual({
      ...FREE,
      bots: 'unlimited',
      runsPer24Hours: 4
    })
    expect(effectiveLimits('free', { retentionDays: 'unlimited', dataRequestTestsPerDay: 'unlimited' })).toMatchObject({
      retentionDays: 'unlimited',
      dataRequestTestsPerDay: 'unlimited'
    })
    // The plan itself is not made unlimited by a user's override
    expect(PLANS.free.bots).toBe(1)
  })

  it('have no runs counted against an unlimited limit, whatever the user used', () => {
    const limits = { ...FREE, runsPer24Hours: 'unlimited' } as const
    expect(usageOf(limits, 7, 500)).toEqual({ limits, botsUsed: 7, runsUsed: 500, runsLeft: 'unlimited' })
  })

  it('are compared as numbers, but never reached or passed when they are unlimited', () => {
    expect([exceeds(3, 2), exceeds(2, 2), exceeds(1e9, 'unlimited')]).toEqual([true, false, false])
    expect([reached(2, 2), reached(1, 2), reached(1e9, 'unlimited')]).toEqual([true, false, false])
    expect([leftOf(5, 7), leftOf(5, 2), leftOf('unlimited', 9)]).toEqual([0, 3, 'unlimited'])
    expect([atMost(30, 14), atMost(10, 14), atMost(400, 'unlimited')]).toEqual([14, 10, 400])
    expect([larger(3, 5), larger(5, 3), larger('unlimited', 3), larger(3, 'unlimited')]).toEqual([
      5,
      5,
      'unlimited',
      'unlimited'
    ])
  })

  it('leave the runs left of a user as the limit less the runs of the 24 hours, down to none', () => {
    expect(usageOf(FREE, 1, 1)).toEqual({ limits: FREE, botsUsed: 1, runsUsed: 1, runsLeft: 1 })
    expect(usageOf(FREE, 0, 5).runsLeft).toBe(0)
    expect(rollingWindowStart(at)).toEqual(new Date(at.getTime() - 24 * HOUR))
  })
})

describe('the limits of the shape of a bot', () => {
  it('name the topics, the fixed items and the retention period that pass the plan', () => {
    expect(breachedLimit(shaped(2, 0), FREE, null)).toBeNull()
    expect(breachedLimit(shaped(3, 0), FREE, null)).toBe(LIMIT.TopicsPerBot)
    expect(breachedLimit(shaped(2, 1), FREE, null)).toBe(LIMIT.FixedItemsPerBot)
    expect(breachedLimit(shaped(1, 0, { enabled: true, days: 15 }), FREE, null)).toBe(LIMIT.RetentionDays)
    expect(breachedLimit(shaped(1, 0, { enabled: true, days: 14 }), FREE, null)).toBeNull()
  })

  it('count a retention period that is switched off as none', () => {
    expect(breachedLimit(shaped(1, 0, { enabled: false, days: 365 }), FREE, null)).toBeNull()
  })

  it('let a bot that is over a limit already keep what it has or go down, and refuse it only for growing', () => {
    const big = shaped(5, 0)

    expect(breachedLimit(big, FREE, big)).toBeNull()
    expect(breachedLimit(shaped(4, 0), FREE, big)).toBeNull()
    expect(breachedLimit(shaped(6, 0), FREE, big)).toBe(LIMIT.TopicsPerBot)
  })
})

describe('every limit of the shape that a bot passes (task 22.6)', () => {
  it('names all of them and not only the first, and leaves the retention out, which a plan cuts and never refuses', () => {
    expect(breachedLimits(shaped(2, 0), FREE)).toEqual([])
    expect(breachedLimits(shaped(3, 1), FREE)).toEqual([LIMIT.TopicsPerBot, LIMIT.FixedItemsPerBot])
    expect(breachedLimits(shaped(1, 0, { enabled: true, days: 365 }), FREE)).toEqual([])
    expect(breachedLimits(shaped(50, 50), { ...FREE, topicsPerBot: UNLIMITED, fixedItemsPerBot: UNLIMITED })).toEqual(
      []
    )
  })
})

/** The store of the limits in memory. */
class MemoryLimits implements LimitStore {
  records = new Map<string, PlanRecord>([[ANN.id, { plan: 'free', override: {} }]])
  bots = 0
  runs: { since: Date | null } = { since: null }
  runsCount = 0

  recordOf(userId: string): Promise<PlanRecord | null> {
    return Promise.resolve(this.records.get(userId) ?? null)
  }

  countBots(): Promise<number> {
    return Promise.resolve(this.bots)
  }

  countRuns(_userId: string, since: Date): Promise<number> {
    this.runs.since = since
    return Promise.resolve(this.runsCount)
  }

  saveOverride(userId: string, override: LimitOverride): Promise<boolean> {
    const record = this.records.get(userId)
    if (record === undefined) return Promise.resolve(false)
    this.records.set(userId, { ...record, override })
    return Promise.resolve(true)
  }
}

describe("a user's limits", () => {
  const limitsOf = (store = new MemoryLimits()): UserLimits => new UserLimits(store, { now: () => at })

  it("are their plan's, the default plan's for a user with no record", async () => {
    expect(await limitsOf().limitsOf(ANN.id)).toEqual(FREE)
    expect(await limitsOf().runsPer24Hours('00000000-0000-4000-8000-0000000000ff')).toBe(2)
  })

  it('are of a free plan for a user with no record and for one on the free plan, and of a paid one for any plan that is not free (task 25.10)', async () => {
    expect(await limitsOf().hasPaidPlan(ANN.id)).toBe(false)
    expect(isPaidPlan('free')).toBe(false)
    expect(isPaidPlan('pro')).toBe(true)
  })

  it('show the bots used and the runs of the rolling 24 hours, used and left', async () => {
    const store = new MemoryLimits()
    store.bots = 1
    store.runsCount = 1

    expect(await limitsOf(store).usageOf(ANN.id)).toEqual({
      plan: 'free',
      limits: FREE,
      botsUsed: 1,
      runsUsed: 1,
      runsLeft: 1
    })
    expect(store.runs.since).toEqual(new Date(at.getTime() - 24 * HOUR))
  })

  it('are raised for one user by an admin, who may replace and clear the override', async () => {
    const limits = limitsOf()

    expect(await limits.setOverride(ANN.id, { bots: 3 })).toEqual(succeeded({ ...FREE, bots: 3 }))
    expect(await limits.limitsOf(ANN.id)).toEqual({ ...FREE, bots: 3 })
    expect(await limits.setOverride(ANN.id, { runsPer24Hours: 9 })).toEqual(succeeded({ ...FREE, runsPer24Hours: 9 }))
    expect(await limits.setOverride(ANN.id, {})).toEqual(succeeded(FREE))
  })

  it('are made unlimited by an admin and taken back by the next override', async () => {
    const limits = limitsOf()

    expect(await limits.setOverride(ANN.id, { bots: 'unlimited' })).toEqual(succeeded({ ...FREE, bots: 'unlimited' }))
    expect(await limits.overrideOf(ANN.id)).toEqual({ bots: 'unlimited' })
    expect(await limits.runsPer24Hours(ANN.id)).toBe(FREE.runsPer24Hours)
    expect(await limits.setOverride(ANN.id, { bots: 4 })).toEqual(succeeded({ ...FREE, bots: 4 }))
  })

  it('refuse an override that is not a whole number from zero, and one for a user who is not there', async () => {
    const limits = limitsOf()

    expect(await limits.setOverride(ANN.id, { bots: -1 })).toEqual(failed(OVERRIDE_FAILURE.Invalid))
    expect(await limits.setOverride(ANN.id, { bots: 1.5 })).toEqual(failed(OVERRIDE_FAILURE.Invalid))
    expect(await limits.setOverride(ANN.id, { bots: 'many' as 'unlimited' })).toEqual(failed(OVERRIDE_FAILURE.Invalid))
    expect(await limits.setOverride('00000000-0000-4000-8000-0000000000ff', { bots: 2 })).toEqual(
      failed(OVERRIDE_FAILURE.NotFound)
    )
  })

  it('are served to the signed-in user by the controller', async () => {
    const store = new MemoryLimits()
    store.runsCount = 3

    expect(await new PlansController(limitsOf(store)).read(ANN)).toMatchObject({ runsUsed: 3, runsLeft: 0 })
  })

  it('are the three plans of the code, Free, Plus and Pro, each with the limits of the specification', async () => {
    expect(await limitsOf().plans()).toEqual([
      { id: 'free', limits: FREE },
      { id: 'plus', limits: PLANS.plus },
      { id: 'pro', limits: PLANS.pro }
    ])
    expect([PLANS.plus, PLANS.pro].map((limits) => [limits.bots, limits.topicsPerBot, limits.runsPer24Hours])).toEqual([
      [2, 10, 5],
      [5, 12, 5]
    ])
    expect(
      [PLANS.plus, PLANS.pro].map((limits) => [limits.fixedItemsPerBot, limits.guestsPerBot, limits.retentionDays])
    ).toEqual([
      [3, 3, 30],
      [5, 10, 60]
    ])
    expect(['free', 'plus', 'pro'].map(isPaidPlan)).toEqual([false, true, true])
  })

  it('are those an admin set for a plan, in the list and for its users, and the plan limits of the code where none was set', async () => {
    const set = { ...FREE, bots: 3, runsPer24Hours: 9 }
    const stored = new UserLimits(new MemoryLimits(), { now: () => at }, () => Promise.resolve(set))

    expect((await stored.plans()).map((plan) => plan.limits)).toEqual([set, set, set])
    expect(await stored.limitsOf(ANN.id)).toEqual(set)
    // A limit raised for one user still never lowers what the plan gives
    const store = new MemoryLimits()
    await new UserLimits(store, { now: () => at }, () => Promise.resolve(set)).setOverride(ANN.id, { bots: 2 })
    expect((await new UserLimits(store, { now: () => at }, () => Promise.resolve(set)).limitsOf(ANN.id)).bots).toBe(3)
    expect(await limitsOf().limitsOf(ANN.id)).toEqual(FREE)
  })
})

describe('the bots under the limits of a plan', () => {
  let ids = 0
  const botsOf = (store: MemoryBots, limits: UserLimits, newBotSchedule?: NewBotSchedule): Bots =>
    new Bots(
      store,
      new BotSchedules(new InMemoryJobQueue()),
      { now: () => at },
      () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`,
      limits,
      newBotSchedule
    )
  const limitsWith = (override: LimitOverride): UserLimits => {
    const store = new MemoryLimits()
    store.records.set(ANN.id, { plan: 'free', override })
    return new UserLimits(store, { now: () => at })
  }
  const small = shaped(2, 0)

  it('refuse a second bot of a Free user, and a bot that is not the first once a bot is deleted', async () => {
    const bots = botsOf(new MemoryBots(), limitsWith({}))
    const first = await bots.create(ANN, { name: 'One', configuration: small })
    if (!first.ok) throw new Error('the first bot is allowed')

    expect(await bots.create(ANN, { name: 'Two', configuration: small })).toEqual(failed({ limit: LIMIT.Bots }))
    await bots.delete(ANN, first.value.id)
    expect((await bots.create(ANN, { name: 'Two', configuration: small })).ok).toBe(true)
  })

  it('let a user whose bots are unlimited make as many as they like, and keep every kind of limit off a bot', async () => {
    const bots = botsOf(
      new MemoryBots(),
      limitsWith({
        bots: 'unlimited',
        topicsPerBot: 'unlimited',
        retentionDays: 'unlimited',
        fixedItemsPerBot: 'unlimited'
      })
    )
    const wide = shaped(3, 4, { enabled: true, days: 3650 })

    for (const name of ['One', 'Two', 'Three', 'Four']) {
      expect((await bots.create(ANN, { name, configuration: wide })).ok).toBe(true)
    }
    expect((await bots.retentions()).every(({ days }) => days === 3650 || days === 3)).toBe(true)
  })

  it('start a new bot on the schedule it names, else the one an admin set, else the code’s, and leave a bot that exists as it is', async () => {
    const bare = Object.fromEntries(
      Object.entries(small).filter(([key]) => key !== 'schedule')
    ) as CreateBot['configuration']
    const stored: { times?: string[] } = {}
    const store = new MemoryBots()
    const bots = botsOf(store, limitsWith({ bots: 'unlimited' }), () =>
      Promise.resolve(stored.times === undefined ? undefined : { times: stored.times })
    )
    const timesOf = async (name: string, configuration: CreateBot['configuration']): Promise<string[]> => {
      const made = await bots.create(ANN, { name, configuration })
      if (!made.ok) throw new Error('the bot is allowed')
      return made.value.configuration.schedule.times
    }

    expect(await timesOf('One', bare)).toEqual(['09:00'])
    stored.times = ['07:30', '19:30']
    expect(await timesOf('Two', bare)).toEqual(['07:30', '19:30'])
    expect(await timesOf('Three', { ...bare, schedule: { times: ['12:00'] } })).toEqual(['12:00'])
    const [first] = await bots.list(ANN)
    // A bot that exists keeps the schedule it was made with
    const read = await bots.read(ANN, first?.id ?? '')
    expect(read.ok && read.value.configuration.schedule.times).toEqual(['09:00'])
  })

  it('allow a second bot to a user whose limit an admin raised', async () => {
    const bots = botsOf(new MemoryBots(), limitsWith({ bots: 2 }))

    expect((await bots.create(ANN, { name: 'One', configuration: small })).ok).toBe(true)
    expect((await bots.create(ANN, { name: 'Two', configuration: small })).ok).toBe(true)
    expect(await bots.create(ANN, { name: 'Three', configuration: small })).toEqual(failed({ limit: LIMIT.Bots }))
  })

  it('refuse a bot of too many topics and a save that grows a bot past the plan, and save one that shrinks it', async () => {
    const bots = botsOf(new MemoryBots(), limitsWith({ topicsPerBot: 5 }))
    const created = await bots.create(ANN, { name: 'One', configuration: shaped(5, 0) })
    if (!created.ok) throw new Error('five topics are allowed')
    const id = created.value.id

    expect(await bots.create(ANN, { name: 'Two', configuration: shaped(6, 0) })).toEqual(
      failed({ limit: LIMIT.TopicsPerBot })
    )
    expect(await bots.update(ANN, id, { name: 'One', version: 1, configuration: shaped(6, 0) })).toEqual(
      failed({ limit: LIMIT.TopicsPerBot })
    )
    expect(await bots.update(ANN, id, { name: 'One', version: 1, configuration: shaped(3, 0) })).toMatchObject({
      ok: true
    })
    expect(
      await bots.update(ANN, '00000000-0000-4000-8000-0000000000ff', {
        name: 'One',
        version: 1,
        configuration: shaped(1, 0)
      })
    ).toEqual(failed('not-found'))
  })

  it('tell the limit by its code and its status, 403', async () => {
    const bots = botsOf(new MemoryBots(), limitsWith({}))
    const controller = new BotsController(
      bots,
      new DestinationTokens(
        bots,
        new MemoryTokens(),
        null,
        { refusalOf: () => Promise.resolve(null) },
        { now: () => at }
      ),
      new RequestSecrets(bots, new MemoryRequestSecrets(), null, { now: () => new Date(0) }, NO_BOT_DRAFTS),
      NO_COPIES,
      NO_IMAGES,
      NO_MANAGER_NOTICES,
      NO_GIFTS
    )
    await controller.create(ANN, { name: 'One', configuration: small })

    const refusal = async (name: string, configuration: typeof small): Promise<unknown> =>
      (async () => controller.create(ANN, { name, configuration }))().catch((error: unknown) => {
        const { status, response } = error as { status: number; response: unknown }
        return { status, response }
      })

    expect(await refusal('Two', small)).toMatchObject({ status: 403, response: { code: 'bot_limit' } })
    expect(await refusal('Two', shaped(3, 0))).toMatchObject({ response: { code: 'topic_limit' } })
    expect(await refusal('Two', shaped(1, 1))).toMatchObject({ response: { code: 'fixed_item_limit' } })
    expect(await refusal('Two', shaped(1, 0, { enabled: true, days: 30 }))).toMatchObject({
      response: { code: 'retention_limit' }
    })
  })
})

describe('the tests of the editor of the data requests', () => {
  it("are a user's own limit, the plan's 20 until an admin raises it or makes it unlimited", async () => {
    const store = new MemoryLimits()
    const perDay = testsPerDayOf(new UserLimits(store, { now: () => at }))

    expect(await perDay(ANN.id)).toBe(20)
    store.records.set(ANN.id, { plan: 'free', override: { dataRequestTestsPerDay: 'unlimited' } })
    expect(await perDay(ANN.id)).toBe('unlimited')
    store.records.set(ANN.id, { plan: 'free', override: { dataRequestTestsPerDay: 50 } })
    expect(await perDay(ANN.id)).toBe(50)
  })
})

describe('the longest sentence that a bot is set up from (I-227)', () => {
  const sentenceOf = async (record: PlanRecord | null, stored?: Limits): Promise<number> => {
    const store = new MemoryLimits()
    if (record !== null) store.records.set(ANN.id, record)
    const limits = new UserLimits(store, { now: () => at }, () => Promise.resolve(stored))
    return (await limits.limitsOf(ANN.id)).sentenceLength
  }

  it('is 500 for the plan, whatever was stored before it existed', async () => {
    expect(FREE.sentenceLength).toBe(500)
    expect(await sentenceOf(null)).toBe(500)
    expect(await sentenceOf({ plan: 'free', override: { bots: 3 } })).toBe(500)
  })

  it("is the plan's own where an admin set another, and raised for one user, never lowered", async () => {
    expect(await sentenceOf(null, { ...FREE, sentenceLength: 800 })).toBe(800)
    expect(await sentenceOf({ plan: 'free', override: { sentenceLength: 2000 } })).toBe(2000)
    expect(await sentenceOf({ plan: 'free', override: { sentenceLength: 100 } })).toBe(500)
    expect(
      await sentenceOf({ plan: 'free', override: { sentenceLength: 1000 } }, { ...FREE, sentenceLength: 800 })
    ).toBe(1000)
  })

  it('is never above 4000, whatever a store holds, and has no unlimited', () => {
    expect(effectiveLimits('free', { sentenceLength: 4000 }).sentenceLength).toBe(4000)
    expect(effectiveLimits('free', { sentenceLength: 9000 }).sentenceLength).toBe(4000)
    expect(
      effectiveLimits('free', { sentenceLength: 'unlimited' } as unknown as { sentenceLength: number }).sentenceLength
    ).toBe(4000)
  })

  it('is a number from 3 to 4000 when an admin raises it for a user', async () => {
    const limits = new UserLimits(new MemoryLimits(), { now: () => at })

    expect(await limits.setOverride(ANN.id, { sentenceLength: 4000 })).toEqual(
      succeeded({ ...FREE, sentenceLength: 4000 })
    )
    expect(await limits.setOverride(ANN.id, { sentenceLength: 3 })).toEqual(succeeded(FREE))
    for (const value of [4001, 2, 0, -1, 1.5, 'unlimited', 'many']) {
      expect(await limits.setOverride(ANN.id, { sentenceLength: value as number })).toEqual(
        failed(OVERRIDE_FAILURE.Invalid)
      )
    }
  })
})
