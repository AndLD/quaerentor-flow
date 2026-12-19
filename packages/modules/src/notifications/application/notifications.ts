import type { Permission } from '@quaerentor/contracts'
import type { Clock, Logger, Notice, Notifier } from '@quaerentor/kernel'
import { permissionFor } from './audience.js'
import type { NotificationCursor, NotificationRepository, StoredNotification } from './notification-repository.js'

export const NOTIFICATIONS = Symbol('Notifications')

export const NOTIFICATION_PAGE_SIZE = 20

/** How long the work that raised an event waits for its notification: a slow store must not hold a sign-in or a password change. */
export const NOTIFICATION_WAIT_MS = 2000

/** Who the admins of a permission are. */
export type AdminsOf = (permission: Permission) => Promise<readonly string[]>

export interface NotificationPage {
  readonly items: readonly StoredNotification[]
  readonly unread: number
  readonly next: NotificationCursor | null
}

/** The notifications of the service (task 15.1): the events become them, and a person reads their own. */
export class Notifications implements Notifier {
  constructor(
    private readonly repository: NotificationRepository,
    private readonly adminsOf: AdminsOf,
    private readonly clock: Clock,
    private readonly newId: () => string,
    private readonly log: Logger,
    private readonly waitMs = NOTIFICATION_WAIT_MS
  ) {}

  tell(userId: string, notice: Notice): Promise<void> {
    return this.keep(() => Promise.resolve([userId]), notice)
  }

  tellAdmins(notice: Notice): Promise<void> {
    return this.keep(() => this.adminsOf(permissionFor(notice.kind)), notice)
  }

  async page(userId: string, after?: NotificationCursor): Promise<NotificationPage> {
    const [found, unread] = await Promise.all([
      // One more than the page, to know whether there are older ones
      this.repository.page(userId, NOTIFICATION_PAGE_SIZE + 1, after),
      this.repository.unread(userId)
    ])
    const items = found.slice(0, NOTIFICATION_PAGE_SIZE)
    const last = items.at(-1)
    const more = found.length > items.length && last !== undefined
    return { items, unread, next: more ? { at: last.at, id: last.id } : null }
  }

  /** The unread left, or none when the user has no notification of the id. */
  async read(userId: string, id: string): Promise<number | null> {
    return (await this.repository.markRead(userId, id, this.clock.now())) ? this.repository.unread(userId) : null
  }

  async readAll(userId: string): Promise<number> {
    await this.repository.markAllRead(userId, this.clock.now())
    return this.repository.unread(userId)
  }

  // The notification is waited for up to `waitMs`, and goes on being kept after it
  private keep(recipients: () => Promise<readonly string[]>, notice: Notice): Promise<void> {
    return new Promise((resolve) => {
      const timer = setTimeout(resolve, this.waitMs)
      void this.store(recipients, notice).then(() => {
        clearTimeout(timer)
        resolve()
      })
    })
  }

  // A notification that cannot be kept is logged: the work that raised the event is done already, and must not fail for it
  private async store(recipients: () => Promise<readonly string[]>, { kind, params, key }: Notice): Promise<void> {
    try {
      const at = this.clock.now()
      await this.repository.add(
        (await recipients()).map((userId) => {
          const id = this.newId()
          return { id, userId, kind, params: params ?? {}, key: key ?? id, at, readAt: null }
        })
      )
    } catch (error) {
      this.log.error({ error, kind }, 'a notification was not kept')
    }
  }
}
