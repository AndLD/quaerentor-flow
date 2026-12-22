import { ConflictException, NotFoundException } from '@nestjs/common'
import { ADMIN_USERS_PAGE_SIZE, API_ERROR_CODE, limitOverrideSchema, PERMISSION } from '@quaerentor/contracts'
import { requiredOf } from '../../src/access/index.js'
import { UserAdmin, USER_ADMIN_REFUSAL } from '../../src/admin-users/application/user-admin.js'
import type { AdminUserRecord } from '../../src/admin-users/application/user-admin-store.js'
import { AdminUsersModule } from '../../src/admin-users/admin-users.module.js'
import { USER_ADMIN } from '../../src/admin-users/application/user-admin.js'
import { AdminUsersController } from '../../src/admin-users/interfaces/admin-users.controller.js'
import type { LimitStore, PlanRecord } from '../../src/plans/application/limit-store.js'
import { UserLimits } from '../../src/plans/application/user-limits.js'
import type { LimitOverride } from '../../src/plans/domain/plan.js'
import { MemoryUserAdmin } from '../support/memory-user-admin.js'

const NOW = new Date('2026-12-17T10:00:00Z')
const idOf = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const NONE = idOf(9999)

/** The limits of the plans module over users in memory. */
class MemoryLimits implements LimitStore {
  readonly overrides = new Map<string, LimitOverride>()
  constructor(private readonly users: ReadonlySet<string>) {}
  recordOf(userId: string): Promise<PlanRecord | null> {
    return Promise.resolve(this.users.has(userId) ? { plan: 'free', override: this.overrides.get(userId) ?? {} } : null)
  }
  countBots(): Promise<number> {
    return Promise.resolve(1)
  }
  countRuns(): Promise<number> {
    return Promise.resolve(1)
  }
  saveOverride(userId: string, override: LimitOverride): Promise<boolean> {
    if (!this.users.has(userId)) return Promise.resolve(false)
    this.overrides.set(userId, override)
    return Promise.resolve(true)
  }
}

const recordOf = (n: number, rest: Partial<AdminUserRecord> = {}): AdminUserRecord => ({
  id: idOf(n),
  email: `user${String(n)}@example.com`,
  name: null,
  access: 'active',
  plan: 'free',
  admin: false,
  createdAt: new Date(NOW.getTime() + n * 1000),
  ...rest
})

function setUp(count = 3): {
  admin: UserAdmin
  store: MemoryUserAdmin
  ended: string[]
  synced: string[]
  controller: AdminUsersController
} {
  const store = new MemoryUserAdmin()
  for (let n = 1; n <= count; n += 1) store.users.set(idOf(n), recordOf(n))
  const ended: string[] = []
  const synced: string[] = []
  const limits = new UserLimits(new MemoryLimits(new Set(store.users.keys())), { now: () => NOW })
  const admin = new UserAdmin(
    store,
    limits,
    {
      endAll: (userId: string) => {
        ended.push(userId)
        return Promise.resolve({ ended: 1, unrevoked: 0 })
      }
    },
    {
      syncSchedule: (_userId: string, botId: string) => {
        synced.push(botId)
        return Promise.resolve()
      }
    },
    { now: () => NOW }
  )
  return { admin, store, ended, synced, controller: new AdminUsersController(admin) }
}

describe('the users of the admin area', () => {
  it('lists the users the newest first, a page at a time, and finds them by part of an email', async () => {
    const { admin } = setUp(ADMIN_USERS_PAGE_SIZE + 5)

    const first = await admin.search({})
    expect(first.users).toHaveLength(ADMIN_USERS_PAGE_SIZE)
    expect(first.users[0]?.email).toBe(`user${String(ADMIN_USERS_PAGE_SIZE + 5)}@example.com`)
    expect(first.next).not.toBeNull()

    const second = await admin.search({ after: first.next ?? undefined })
    expect(second.users).toHaveLength(5)
    expect(second.next).toBeNull()
    expect(new Set([...first.users, ...second.users].map(({ id }) => id)).size).toBe(ADMIN_USERS_PAGE_SIZE + 5)

    expect((await admin.search({ search: 'USER7@' })).users.map(({ email }) => email)).toEqual(['user7@example.com'])
    expect((await admin.search({ search: 'nobody' })).users).toEqual([])
  })

  it("answers a user's page: the bots, the usage and the limits with what was raised", async () => {
    const { admin, store } = setUp()
    store.bots.set(idOf(1), [{ id: idOf(100), name: 'News', state: 'active', updatedAt: NOW }])

    expect(await admin.detail(NONE)).toBeNull()
    expect(await admin.detail(idOf(1))).toMatchObject({
      user: { id: idOf(1), access: 'active', admin: false, createdAt: '2026-12-17T10:00:01.000Z' },
      bots: [{ id: idOf(100), name: 'News', state: 'active' }],
      limits: {
        usage: { plan: 'free', botsUsed: 1, runsUsed: 1, limits: { bots: 1, runsPer24Hours: 2 } },
        override: {
          bots: null,
          topicsPerBot: null,
          runsPer24Hours: null,
          fixedItemsPerBot: null,
          retentionDays: null,
          dataRequestTestsPerDay: null
        }
      }
    })
  })

  it('blocks an active user: their sessions end and their active bots are paused, and a second block ends the sessions again', async () => {
    const { admin, store, ended, synced } = setUp()
    store.bots.set(idOf(1), [
      { id: idOf(100), name: 'Active', state: 'active', updatedAt: NOW },
      { id: idOf(101), name: 'Paused', state: 'paused', pauseReason: 'user', updatedAt: NOW }
    ])

    const blocked = await admin.block(idOf(1))

    expect(blocked.ok && blocked.value.user.access).toBe('blocked')
    expect(blocked.ok && blocked.value.bots).toEqual([
      { id: idOf(100), name: 'Active', state: 'paused', pauseReason: 'blocked', updatedAt: NOW.toISOString() },
      { id: idOf(101), name: 'Paused', state: 'paused', pauseReason: 'user', updatedAt: NOW.toISOString() }
    ])
    expect(ended).toEqual([idOf(1)])
    // Each bot that is paused now has its schedule mirrored, so that the queue stops its repeated runs (I-66)
    expect(synced).toEqual([idOf(100), idOf(101)])
    // A second block ends the sessions again, in case the first could not
    expect((await admin.block(idOf(1))).ok).toBe(true)
    expect(ended).toEqual([idOf(1), idOf(1)])
  })

  it('does not block a user who holds a role, a user who waits, or one who is not there', async () => {
    const { admin, store, ended } = setUp()
    store.users.set(idOf(1), recordOf(1, { admin: true }))
    store.users.set(idOf(2), recordOf(2, { access: 'waiting' }))

    expect(await admin.block(idOf(1))).toEqual({ ok: false, error: USER_ADMIN_REFUSAL.IsAdmin })
    expect(await admin.block(idOf(2))).toEqual({ ok: false, error: USER_ADMIN_REFUSAL.NotActive })
    expect(await admin.block(NONE)).toEqual({ ok: false, error: USER_ADMIN_REFUSAL.NotFound })
    expect(ended).toEqual([])
    expect(store.users.get(idOf(1))?.access).toBe('active')
  })

  it('notes a block and an unblock only when they change the user', async () => {
    const { admin } = setUp()
    let changes = 0
    const changed = (): void => {
      changes += 1
    }

    await admin.unblock(idOf(1), changed)
    await admin.block(idOf(1), changed)
    await admin.block(idOf(1), changed)
    await admin.unblock(idOf(1), changed)

    expect(changes).toBe(2)
  })

  it('unblocks a user and leaves their bots paused', async () => {
    const { admin, store } = setUp()
    store.bots.set(idOf(1), [{ id: idOf(100), name: 'Active', state: 'active', updatedAt: NOW }])
    await admin.block(idOf(1))

    const unblocked = await admin.unblock(idOf(1))

    expect(unblocked.ok && unblocked.value.user.access).toBe('active')
    expect(unblocked.ok && unblocked.value.bots[0]).toMatchObject({ state: 'paused', pauseReason: 'blocked' })
    expect(await admin.unblock(NONE)).toEqual({ ok: false, error: USER_ADMIN_REFUSAL.NotFound })
  })

  it('closes the test mode for a user and opens it again, noting a change only when it is one', async () => {
    const { admin, controller } = setUp()
    const noted: number[] = []
    const changed = (): void => void noted.push(1)

    const closed = await admin.setTestClosed(idOf(1), true, changed)
    expect(closed.ok && closed.value.testMode).toEqual({ closed: true })
    await admin.setTestClosed(idOf(1), true, changed)
    expect((await controller.testMode(idOf(1), { closed: false })).testMode).toEqual({ closed: false })
    await admin.setTestClosed(idOf(1), false)

    expect(noted).toHaveLength(1)
    await expect(controller.testMode(NONE, { closed: true })).rejects.toBeInstanceOf(NotFoundException)
    expect(() => controller.testMode('not-an-id', { closed: true })).toThrow(NotFoundException)
  })

  it('raises limits for a user, and the limits left empty are the plan again', async () => {
    const { admin } = setUp()
    const none = {
      bots: null,
      topicsPerBot: null,
      runsPer24Hours: null,
      fixedItemsPerBot: null,
      retentionDays: null,
      dataRequestTestsPerDay: null
    }

    const raised = await admin.setLimits(idOf(1), { ...none, bots: 5, runsPer24Hours: 50 })
    expect(raised.ok && raised.value.usage.limits).toMatchObject({ bots: 5, runsPer24Hours: 50, topicsPerBot: 2 })
    expect(raised.ok && raised.value.override).toEqual({ ...none, bots: 5, runsPer24Hours: 50 })

    const cleared = await admin.setLimits(idOf(1), none)
    expect(cleared.ok && cleared.value.usage.limits.bots).toBe(1)
    expect(await admin.setLimits(NONE, none)).toEqual({ ok: false, error: USER_ADMIN_REFUSAL.NotFound })
  })

  it('refuses a number that is not a whole number from 0 to a million in the contract', () => {
    const none = {
      bots: null,
      topicsPerBot: null,
      runsPer24Hours: null,
      fixedItemsPerBot: null,
      retentionDays: null,
      dataRequestTestsPerDay: null
    }

    expect(limitOverrideSchema.safeParse({ ...none, bots: 1_000_000 }).success).toBe(true)
    for (const bad of [-1, 1.5, 1_000_001, '5']) {
      expect(limitOverrideSchema.safeParse({ ...none, bots: bad }).success).toBe(false)
    }
    expect(limitOverrideSchema.safeParse({ bots: 5 }).success).toBe(false)
  })
})

describe('the controller of the users of the admin area', () => {
  it('answers the routes and turns a refusal into the HTTP error of it', async () => {
    const { controller, store } = setUp()
    store.users.set(idOf(2), recordOf(2, { admin: true }))
    store.users.set(idOf(3), recordOf(3, { access: 'waiting' }))
    const none = {
      bots: null,
      topicsPerBot: null,
      runsPer24Hours: null,
      fixedItemsPerBot: null,
      retentionDays: null,
      dataRequestTestsPerDay: null
    }

    expect((await controller.search({})).users).toHaveLength(3)
    expect((await controller.read(idOf(1))).user.id).toBe(idOf(1))
    await expect(controller.read(NONE)).rejects.toBeInstanceOf(NotFoundException)
    expect(() => controller.read('not-an-id')).toThrow(NotFoundException)
    await expect(controller.block(idOf(2))).rejects.toMatchObject({
      response: { code: API_ERROR_CODE.UserIsAdmin }
    })
    await expect(controller.block(idOf(3))).rejects.toBeInstanceOf(ConflictException)
    await expect(controller.block(idOf(3))).rejects.toMatchObject({ response: { code: API_ERROR_CODE.UserNotActive } })
    expect((await controller.block(idOf(1))).user.access).toBe('blocked')
    expect((await controller.unblock(idOf(1))).user.access).toBe('active')
    await expect(controller.unblock(NONE)).rejects.toBeInstanceOf(NotFoundException)
    expect((await controller.limits(idOf(1), { ...none, bots: 4 })).override.bots).toBe(4)
    await expect(controller.limits(NONE, none)).rejects.toBeInstanceOf(NotFoundException)
    await expect(controller.block(NONE)).rejects.toBeInstanceOf(NotFoundException)
    for (const bad of ['1 or 1=1', '']) {
      expect(() => controller.block(bad)).toThrow(NotFoundException)
      expect(() => controller.unblock(bad)).toThrow(NotFoundException)
      expect(() => controller.limits(bad, none)).toThrow(NotFoundException)
    }
  })

  it('is made over the store by the provider of the module', () => {
    const providers = Reflect.getMetadata('providers', AdminUsersModule) as {
      provide: unknown
      useFactory?: (...services: unknown[]) => unknown
    }[]
    const provider = providers.find((each) => each.provide === USER_ADMIN)
    const limits = new UserLimits(new MemoryLimits(new Set()), { now: () => NOW })
    expect(provider?.useFactory?.({}, limits, { endAll: () => undefined }, { now: () => NOW })).toBeInstanceOf(
      UserAdmin
    )
  })

  it('names the permission of each route: view for the list and the page, manage for the block, limits for the limits', () => {
    const permission = (name: keyof AdminUsersController): readonly string[] =>
      requiredOf(AdminUsersController, Reflect.get(AdminUsersController.prototype, name))

    expect(permission('search')).toEqual([PERMISSION.UsersView])
    expect(permission('read')).toEqual([PERMISSION.UsersView])
    expect(permission('block')).toEqual([PERMISSION.UsersManage])
    expect(permission('unblock')).toEqual([PERMISSION.UsersManage])
    expect(permission('limits')).toEqual([PERMISSION.UsersLimits])
    expect(permission('testMode')).toEqual([PERMISSION.UsersLimits])
  })
})
