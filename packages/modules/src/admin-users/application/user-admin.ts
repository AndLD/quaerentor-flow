import {
  ADMIN_USERS_PAGE_SIZE,
  BOT_STATE,
  type AdminUser,
  type AdminUserDetail,
  type AdminUserLimits,
  type AdminUserList,
  type LimitOverride,
  type UserSearch,
  USER_ACCESS_STATE
} from '@quaerentor/contracts'
import { type Clock, failed, type Result, succeeded } from '@quaerentor/kernel'
import type { Sessions } from '../../accounts/index.js'
import type { Bots } from '../../bots/index.js'
import type { Limit } from '@quaerentor/contracts'
import { LIMIT, type LimitName, type LimitOverride as Raised, type UserLimits } from '../../plans/index.js'
import { inRefusedRegion } from '../../test-mode/index.js'
import type { AdminUserRecord, UserAdminStore } from './user-admin-store.js'

/** The token of `UserAdmin` among the providers. */
export const USER_ADMIN = Symbol('UserAdmin')

/** Why a change of a user was refused. */
export const USER_ADMIN_REFUSAL = { NotFound: 'not-found', IsAdmin: 'is-admin', NotActive: 'not-active' } as const
export type UserAdminRefusal = (typeof USER_ADMIN_REFUSAL)[keyof typeof USER_ADMIN_REFUSAL]

const userOf = ({ id, email, name, access, plan, admin, tags, createdAt }: AdminUserRecord): AdminUser => ({
  id,
  email,
  name,
  access,
  plan,
  admin,
  tags: [...tags],
  createdAt: createdAt.toISOString()
})

const LIMITS = Object.values(LIMIT)

/** A raised limit as the contract has it: each by its name, the ones that are not raised as none. */
const overrideOf = (raised: Raised): LimitOverride => ({
  bots: raised.bots ?? null,
  topicsPerBot: raised.topicsPerBot ?? null,
  runsPer24Hours: raised.runsPer24Hours ?? null,
  fixedItemsPerBot: raised.fixedItemsPerBot ?? null,
  retentionDays: raised.retentionDays ?? null,
  dataRequestTestsPerDay: raised.dataRequestTestsPerDay ?? null,
  sentenceLength: typeof raised.sentenceLength === 'number' ? raised.sentenceLength : null,
  guestsPerBot: typeof raised.guestsPerBot === 'number' ? raised.guestsPerBot : null
})

/** The limits that a set of the contract names, each by its name; the ones that are none are left out. */
const namedOf = (limits: LimitOverride): Partial<Record<LimitName, Limit>> =>
  Object.fromEntries(LIMITS.flatMap((name) => (limits[name] === null ? [] : [[name, limits[name]]])))

/** The raised limits of the contract as the plans module takes them: the ones left out are the plan's again. */
const raisedOf = (override: LimitOverride): Raised => namedOf(override) as Raised

/**
 * What the admin area does with the users (task 13.3): the list with its search, a user's page, the block that ends their sessions and pauses
 * their bots, and the raising of their limits. Each route that calls it is guarded by its permission.
 */
export class UserAdmin {
  constructor(
    private readonly store: UserAdminStore,
    private readonly limits: UserLimits,
    private readonly sessions: Pick<Sessions, 'endAll'>,
    private readonly bots: Pick<Bots, 'syncSchedule'>,
    private readonly clock: Clock,
    /** Brings the guests of the user's bots within their new limit of guests (task 22.5); the hourly pass does it too. */
    private readonly room: { applyTo(ownerId: string): Promise<number> } = { applyTo: () => Promise.resolve(0) }
  ) {}

  /** A page of the users, the newest first, with the cursor of the next page when there is one. */
  async search({ search = '', tags = [], after }: UserSearch): Promise<AdminUserList> {
    const found = await this.store.page(
      search,
      after === undefined ? null : { createdAt: new Date(after.createdAt), id: after.id },
      ADMIN_USERS_PAGE_SIZE + 1,
      tags
    )
    const users = found.slice(0, ADMIN_USERS_PAGE_SIZE)
    const last = users.at(-1)
    return {
      users: users.map(userOf),
      next: found.length > users.length && last ? { createdAt: last.createdAt.toISOString(), id: last.id } : null
    }
  }

  async detail(userId: string): Promise<AdminUserDetail | null> {
    const found = await this.store.find(userId)
    if (found === null) return null
    return {
      user: userOf(found.user),
      bots: found.bots.map(({ id, name, state, pauseReason, updatedAt }) => ({
        id,
        name,
        state,
        ...(pauseReason && { pauseReason }),
        updatedAt: updatedAt.toISOString()
      })),
      limits: await this.limitsOf(userId),
      testMode: { closed: found.testClosed },
      // By the two signs of a test run, the time zone and the user's own answer: either points to the refused countries
      serviceKeys: {
        on: found.serviceKeys,
        regionHint: inRefusedRegion(found.timeZone) || found.livesOutside === false
      },
      legalAcceptances: [...found.legalAcceptances],
      publishRight: found.publishRight
    }
  }

  /**
   * Blocks an active user who holds no role: their sessions end here and at the identity provider, their requests and their sign-in are
   * refused from then on, and their active bots are paused. A user blocked already stays so.
   */
  async block(
    userId: string,
    changed: () => void = () => undefined
  ): Promise<Result<AdminUserDetail, UserAdminRefusal>> {
    const found = await this.store.find(userId)
    if (found === null) return failed(USER_ADMIN_REFUSAL.NotFound)
    if (found.user.access !== USER_ACCESS_STATE.Blocked) {
      if (found.user.admin) return failed(USER_ADMIN_REFUSAL.IsAdmin)
      if (found.user.access !== USER_ACCESS_STATE.Active) return failed(USER_ADMIN_REFUSAL.NotActive)
      if (!(await this.store.block(userId, this.clock.now()))) return failed(USER_ADMIN_REFUSAL.NotActive)
      changed()
    }
    // Also for a user blocked already: an end that failed after the block is made good by a second block, and it ends nothing twice
    await this.sessions.endAll(userId)
    const detail = await this.detailOf(userId)
    // The store paused the bots; their schedules in the queue stop as a pause of their own stops them (I-66), and for a user blocked
    // already they are made good here too
    if (detail.ok) await this.stopSchedules(userId, detail.value)
    return detail
  }

  /** Lets a blocked user in again; their bots stay paused (a pause with the reason `blocked`) for them to resume. */
  async unblock(
    userId: string,
    changed: () => void = () => undefined
  ): Promise<Result<AdminUserDetail, UserAdminRefusal>> {
    if ((await this.store.find(userId)) === null) return failed(USER_ADMIN_REFUSAL.NotFound)
    if (await this.store.unblock(userId)) changed()
    return this.detailOf(userId)
  }

  /** Replaces what is raised for a user. */
  async setLimits(userId: string, override: LimitOverride): Promise<Result<AdminUserLimits, UserAdminRefusal>> {
    const saved = await this.limits.setOverride(userId, raisedOf(override))
    // The contract's schema has accepted every value, so only a user who is not there is refused
    if (!saved.ok) return failed(USER_ADMIN_REFUSAL.NotFound)
    // The guests of the user's bots rest or come back by the new limit now; a failure here is made good by the hourly pass
    await this.room.applyTo(userId).catch(() => 0)
    return succeeded(await this.limitsOf(userId))
  }

  /**
   * Copies what a preset names to the user's raised limits (task 13.19): the limits it leaves out stay as they were, and what it names
   * replaces what was raised. As any raised limit, a number below the plan's changes nothing.
   */
  async applyPreset(userId: string, preset: LimitOverride): Promise<Result<AdminUserLimits, UserAdminRefusal>> {
    const merged = { ...overrideOf(await this.limits.overrideOf(userId)), ...namedOf(preset) }
    return this.setLimits(userId, merged as LimitOverride)
  }

  /** Closes the test mode, and what the service's Telegram bot sends for them, for a user; or opens it again. */
  async setTestClosed(
    userId: string,
    closed: boolean,
    changed: () => void = () => undefined
  ): Promise<Result<AdminUserDetail, UserAdminRefusal>> {
    if ((await this.store.find(userId)) === null) return failed(USER_ADMIN_REFUSAL.NotFound)
    if (await this.store.setTestClosed(userId, closed, this.clock.now())) changed()
    return this.detailOf(userId)
  }

  /**
   * Puts the user's bots on the service's keys, or back on their own (task 13.21). From the next request on (a run under way may send its remaining requests by the new choice). The
   * answer carries the hint of the countries, which the audit log keeps with the change.
   */
  async setServiceKeys(
    userId: string,
    on: boolean,
    changed: () => void = () => undefined
  ): Promise<Result<AdminUserDetail, UserAdminRefusal>> {
    if ((await this.store.find(userId)) === null) return failed(USER_ADMIN_REFUSAL.NotFound)
    if (await this.store.setServiceKeys(userId, on, this.clock.now())) changed()
    return this.detailOf(userId)
  }

  private async stopSchedules(userId: string, { bots }: AdminUserDetail): Promise<void> {
    for (const { id, state } of bots) if (state === BOT_STATE.Paused) await this.bots.syncSchedule(userId, id)
  }

  private async detailOf(userId: string): Promise<Result<AdminUserDetail, UserAdminRefusal>> {
    const detail = await this.detail(userId)
    return detail === null ? failed(USER_ADMIN_REFUSAL.NotFound) : succeeded(detail)
  }

  private async limitsOf(userId: string): Promise<AdminUserLimits> {
    const [usage, raised] = await Promise.all([this.limits.usageOf(userId), this.limits.overrideOf(userId)])
    return { usage, override: overrideOf(raised) }
  }
}
