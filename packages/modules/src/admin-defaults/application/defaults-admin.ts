import {
  type BotConfiguration,
  DEFAULT_SCHEDULE_TIMES,
  type NewBotSearch,
  type PlanLimits,
  type ServiceDefaults
} from '@quaerentor/contracts'
import type { Clock } from '@quaerentor/kernel'
import { PLANS, type PlanId, type UserLimits } from '../../plans/index.js'

/** The token of `DefaultsOfAdmin` among the providers. */
export const DEFAULTS_OF_ADMIN = Symbol('DefaultsOfAdmin')

type Schedule = BotConfiguration['schedule']

/** Where the defaults an admin set are kept (task 13.14). */
export interface DefaultsStore {
  schedule(): Promise<Schedule | undefined>
  saveSchedule(schedule: Schedule, at: Date): Promise<void>
  /** The search services a new bot starts with: the admin's choice, or the code's before a first one. */
  newBotSearch(): Promise<NewBotSearch>
  saveNewBotSearch(search: NewBotSearch, at: Date): Promise<void>
  savePlanLimits(plan: PlanId, limits: PlanLimits, at: Date): Promise<void>
}

/** Whether an id is that of a plan the service has. */
export const isPlan = (id: string): id is PlanId => Object.hasOwn(PLANS, id)

/**
 * The defaults of the service for the admin area (task 13.14): the schedule and the search services a new bot starts with, and the limits of the plans. A change is
 * read at the next use (a bot made, a limit counted), so it reaches no bot that exists and needs no deployment.
 */
export class DefaultsOfAdmin {
  constructor(
    private readonly store: DefaultsStore,
    private readonly limits: UserLimits,
    private readonly clock: Clock
  ) {}

  async read(): Promise<ServiceDefaults> {
    return {
      schedule: (await this.store.schedule()) ?? { times: [...DEFAULT_SCHEDULE_TIMES] },
      newBotSearch: await this.store.newBotSearch(),
      plans: await this.limits.plans()
    }
  }

  changeSchedule(schedule: Schedule): Promise<void> {
    return this.store.saveSchedule(schedule, this.clock.now())
  }

  /** The search services that a bot made from now on starts with; no bot that exists is changed (28.7). */
  changeNewBotSearch(search: NewBotSearch): Promise<void> {
    return this.store.saveNewBotSearch(search, this.clock.now())
  }

  /** Sets the limits of a plan; false when the service has no such plan. */
  async changePlanLimits(plan: string, limits: PlanLimits): Promise<boolean> {
    if (!isPlan(plan)) return false
    await this.store.savePlanLimits(plan, limits, this.clock.now())
    return true
  }
}
