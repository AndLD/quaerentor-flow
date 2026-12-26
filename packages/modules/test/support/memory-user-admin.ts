import type { AcceptedLegal } from '@quaerentor/contracts'
import type { AdminBotRecord, AdminUserRecord, UserAdminStore, UserPosition } from '../../src/admin-users/index.js'

/** The users of the admin area in memory: the search is a plain `includes`, the order and the position those of the store. */
export class MemoryUserAdmin implements UserAdminStore {
  readonly users = new Map<string, AdminUserRecord>()
  readonly bots = new Map<string, AdminBotRecord[]>()

  page(
    search: string,
    after: UserPosition | null,
    size: number,
    tags: readonly string[] = []
  ): Promise<readonly AdminUserRecord[]> {
    const wanted = search.toLowerCase()
    const found = [...this.users.values()]
      .filter(
        ({ id, email, name }) =>
          [email ?? '', name ?? '', id === search ? id : ''].some(
            (text) => wanted !== '' && text.toLowerCase().includes(wanted)
          ) || wanted === ''
      )
      .filter((user) => tags.every((tagId) => user.tags.some(({ id }) => id === tagId)))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || (a.id < b.id ? 1 : -1))
      .filter(
        (user) =>
          after === null ||
          user.createdAt < after.createdAt ||
          (user.createdAt.getTime() === after.createdAt.getTime() && user.id < after.id)
      )
    return Promise.resolve(found.slice(0, size))
  }

  /** How the identity provider knows each user; a user who is not here has no subject and is not Google-only. */
  readonly identities = new Map<string, { subject: string | null; googleOnly: boolean }>()
  /** The users whose authenticator app was recorded as off. */
  readonly authenticatorOff = new Set<string>()
  readonly testClosed = new Set<string>()
  readonly serviceKeys = new Set<string>()
  readonly timeZones = new Map<string, string>()
  readonly livesOutside = new Map<string, boolean>()
  readonly acceptances = new Map<string, AcceptedLegal[]>()

  find(userId: string): ReturnType<UserAdminStore['find']> {
    const user = this.users.get(userId)
    const testClosed = this.testClosed.has(userId)
    return Promise.resolve(
      user
        ? {
            user,
            bots: this.bots.get(userId) ?? [],
            testClosed,
            serviceKeys: this.serviceKeys.has(userId),
            timeZone: this.timeZones.get(userId) ?? 'UTC',
            livesOutside: this.livesOutside.get(userId) ?? null,
            legalAcceptances: this.acceptances.get(userId) ?? [],
            publishRight: { mayPublish: true, reason: null, publishedBots: 0 }
          }
        : null
    )
  }

  identityOf(userId: string): ReturnType<UserAdminStore['identityOf']> {
    const user = this.users.get(userId)
    if (user === undefined) return Promise.resolve(null)
    const identity = this.identities.get(userId) ?? { subject: `subject-${userId}`, googleOnly: false }
    return Promise.resolve({ ...identity, admin: user.admin })
  }

  recordAuthenticatorOff(userId: string): Promise<void> {
    this.authenticatorOff.add(userId)
    return Promise.resolve()
  }

  setTestClosed(userId: string, closed: boolean): Promise<boolean> {
    if (this.testClosed.has(userId) === closed) return Promise.resolve(false)
    if (closed) this.testClosed.add(userId)
    else this.testClosed.delete(userId)
    return Promise.resolve(true)
  }

  setServiceKeys(userId: string, on: boolean): Promise<boolean> {
    if (this.serviceKeys.has(userId) === on) return Promise.resolve(false)
    if (on) this.serviceKeys.add(userId)
    else this.serviceKeys.delete(userId)
    return Promise.resolve(true)
  }

  block(userId: string, at: Date): Promise<boolean> {
    const user = this.users.get(userId)
    if (user?.access !== 'active') return Promise.resolve(false)
    this.users.set(userId, { ...user, access: 'blocked' })
    this.bots.set(
      userId,
      (this.bots.get(userId) ?? []).map((bot) =>
        bot.state === 'active' ? { ...bot, state: 'paused', pauseReason: 'blocked', updatedAt: at } : bot
      )
    )
    return Promise.resolve(true)
  }

  unblock(userId: string): Promise<boolean> {
    const user = this.users.get(userId)
    if (user?.access !== 'blocked') return Promise.resolve(false)
    this.users.set(userId, { ...user, access: 'active' })
    return Promise.resolve(true)
  }
}
