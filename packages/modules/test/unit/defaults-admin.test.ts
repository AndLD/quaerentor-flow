import {
  DEFAULT_NEW_BOT_SEARCH,
  DEFAULT_SCHEDULE_TIMES,
  type NewBotSearch,
  type PlanLimits
} from '@quaerentor/contracts'
import { DefaultsOfAdmin, type DefaultsStore, isPlan } from '../../src/admin-defaults/index.js'
import { PLANS, UserLimits } from '../../src/plans/index.js'
import type { LimitStore } from '../../src/plans/application/limit-store.js'

const AT = new Date('2026-12-23T12:00:00Z')
const SAVED: PlanLimits = {
  bots: 3,
  topicsPerBot: 4,
  runsPer24Hours: 5,
  fixedItemsPerBot: 1,
  retentionDays: 30,
  dataRequestTestsPerDay: 50,
  sentenceLength: 500,
  guestsPerBot: 1
}

class MemoryDefaults implements DefaultsStore {
  schedule$: { times: string[] } | undefined
  search$: NewBotSearch | undefined
  plan$: PlanLimits | undefined
  saved: Date[] = []

  schedule(): Promise<{ times: string[] } | undefined> {
    return Promise.resolve(this.schedule$)
  }

  saveSchedule(schedule: { times: string[] }, at: Date): Promise<void> {
    this.schedule$ = schedule
    this.saved.push(at)
    return Promise.resolve()
  }

  newBotSearch(): Promise<NewBotSearch> {
    return Promise.resolve(this.search$ ?? DEFAULT_NEW_BOT_SEARCH)
  }

  saveNewBotSearch(search: NewBotSearch, at: Date): Promise<void> {
    this.search$ = search
    this.saved.push(at)
    return Promise.resolve()
  }

  savePlanLimits(_plan: string, limits: PlanLimits, at: Date): Promise<void> {
    this.plan$ = limits
    this.saved.push(at)
    return Promise.resolve()
  }
}

const nobody: LimitStore = {
  recordOf: () => Promise.resolve(null),
  countBots: () => Promise.resolve(0),
  countRuns: () => Promise.resolve(0),
  saveOverride: () => Promise.resolve(false)
}

describe('the defaults of the service for the admin area', () => {
  const setup = (): { store: MemoryDefaults; admin: DefaultsOfAdmin } => {
    const store = new MemoryDefaults()
    const limits = new UserLimits(nobody, { now: () => AT }, () => Promise.resolve(store.plan$))
    return { store, admin: new DefaultsOfAdmin(store, limits, { now: () => AT }) }
  }

  it('shows the code’s schedule and plans until an admin sets others, then what was set', async () => {
    const { admin } = setup()

    expect(await admin.read()).toEqual({
      schedule: { times: [...DEFAULT_SCHEDULE_TIMES] },
      newBotSearch: { googleNews: true, bingNews: false },
      plans: [
        { id: 'free', limits: PLANS.free },
        { id: 'plus', limits: PLANS.plus },
        { id: 'pro', limits: PLANS.pro }
      ]
    })

    await admin.changeSchedule({ times: ['06:00', '18:00'] })
    await admin.changeNewBotSearch({ googleNews: false, bingNews: true })
    expect(await admin.changePlanLimits('free', SAVED)).toBe(true)

    expect(await admin.read()).toEqual({
      schedule: { times: ['06:00', '18:00'] },
      newBotSearch: { googleNews: false, bingNews: true },
      // The store of this test answers one set of limits for every plan
      plans: [
        { id: 'free', limits: SAVED },
        { id: 'plus', limits: SAVED },
        { id: 'pro', limits: SAVED }
      ]
    })
  })

  it('keeps the time of each change, and refuses the limits of a plan that the service does not have', async () => {
    const { admin, store } = setup()

    await admin.changeSchedule({ times: ['06:00'] })
    expect(await admin.changePlanLimits('gone', SAVED)).toBe(false)
    expect(await admin.changePlanLimits('toString', SAVED)).toBe(false)

    expect(store.saved).toEqual([AT])
    expect(store.plan$).toBeUndefined()
    expect([isPlan('free'), isPlan('gone'), isPlan('constructor')]).toEqual([true, false, false])
  })
})
