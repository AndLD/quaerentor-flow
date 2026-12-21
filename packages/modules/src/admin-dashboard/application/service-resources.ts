import {
  SERVICE_BOT_CHECK,
  type ServiceCheck,
  type ServiceKeyResource,
  type ServiceResources,
  type TestLimits
} from '@quaerentor/contracts'
import type { Clock } from '@quaerentor/kernel'
import {
  KEY_OUT_REASON,
  keyPeriodOf,
  outIn,
  type ServiceKeyRepository,
  type StoredServiceKey
} from '../../service-keys/index.js'
import {
  dayOf,
  daysBetween,
  endOfCap,
  funnelOf,
  type FunnelUser,
  testDaysOf,
  type TestRunOfDay
} from './service-figures.js'

const DAY_MS = 86_400_000
/** The days of the charts, today included, and of the pace that says when a cap ends. */
const CHART_DAYS = 30
const PACE_DAYS = 7
/** The weeks of sign-ups that the way of the users is shown for. */
const FUNNEL_WEEKS = 8

/** What the figures of the service's resources are read from, beside the keys. */
export interface ServiceResourcesStore {
  /** The checks kept, by their target. */
  checks(): Promise<Map<string, ServiceCheck>>
  testRunsSince(since: Date): Promise<TestRunOfDay[]>
  /** The users who signed up since a time, with the steps of the first setup each reached. */
  signUpsSince(since: Date): Promise<FunnelUser[]>
}

/** The limits of the test mode as they are now, and the admin's change of them. */
export interface AdminTestLimits {
  read(): Promise<TestLimits>
  save(limits: TestLimits, at: Date): Promise<void>
}

const NO_CHECK: ServiceCheck = { okAt: null, badAt: null, reason: null }

/** The token of `ServiceResourcesOfAdmin` among the providers. */
export const SERVICE_RESOURCES = Symbol('ServiceResources')

/**
 * The service's own resources as the admins see them (task 21.7): each key and the bot with their checks and use, what the test mode brings,
 * and its limits; and the admin's actions on them. Nothing of it holds a key.
 */
export class ServiceResourcesOfAdmin {
  constructor(
    private readonly keys: ServiceKeyRepository,
    private readonly store: ServiceResourcesStore,
    private readonly limits: AdminTestLimits,
    private readonly clock: Clock
  ) {}

  async read(): Promise<ServiceResources> {
    const now = this.clock.now()
    const first = dayOf(new Date(now.getTime() - (CHART_DAYS - 1) * DAY_MS))
    const chart = daysBetween(new Date(first), now)
    const [checks, keys, runs, users, limits] = await Promise.all([
      this.store.checks(),
      this.keys.list(),
      this.store.testRunsSince(new Date(first)),
      this.store.signUpsSince(new Date(now.getTime() - FUNNEL_WEEKS * 7 * DAY_MS)),
      this.limits.read()
    ])
    return {
      keys: await Promise.all(
        keys.map((key) => this.resourceOf(key, { first, chart }, checks.get(key.id) ?? NO_CHECK, now))
      ),
      bot: checks.get(SERVICE_BOT_CHECK) ?? NO_CHECK,
      testDays: testDaysOf(chart, runs),
      funnel: funnelOf(users),
      limits
    }
  }

  /** Takes a key out of use until it is put back; false when no key has the id. */
  async withdraw(id: string): Promise<boolean> {
    const key = (await this.keys.list()).find((each) => each.id === id)
    if (key === undefined) return false
    await this.keys.takeOut(id, KEY_OUT_REASON.Withdrawn, keyPeriodOf(key.provider, this.clock.now()))
    return true
  }

  restore(id: string): Promise<boolean> {
    return this.keys.putBack(id)
  }

  changeLimits(limits: TestLimits): Promise<void> {
    return this.limits.save(limits, this.clock.now())
  }

  private async resourceOf(
    { id, provider, label, cap, out }: StoredServiceKey,
    { first, chart }: { readonly first: string; readonly chart: readonly string[] },
    check: ServiceCheck,
    now: Date
  ): Promise<ServiceKeyResource> {
    const period = keyPeriodOf(provider, now)
    const [usage, days] = await Promise.all([this.keys.usageOf(id, period), this.keys.daysOf(id, first)])
    const byDay = new Map(days.map(({ day, requests }) => [day, requests]))
    const left = Math.max(cap - usage.requests, 0)
    const lastWeek = chart.slice(-PACE_DAYS).map((day) => byDay.get(day) ?? 0)
    return {
      id,
      provider,
      label,
      cap,
      period,
      ...usage,
      left,
      outFor: outIn(out, period) ?? null,
      endsOn: endOfCap({ left, cap, period }, lastWeek, now),
      check,
      days: chart.map((day) => ({ day, requests: byDay.get(day) ?? 0 }))
    }
  }
}
