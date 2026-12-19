// The notifications in memory, and a notifier that records what it was told, for the tests of the modules that raise events.
import type { Notice, Notifier } from '@quaerentor/kernel'
import type {
  NotificationCursor,
  NotificationRepository,
  StoredNotification
} from '../../../src/notifications/application/notification-repository.js'

export class MemoryNotifications implements NotificationRepository {
  readonly kept: StoredNotification[] = []

  add(notifications: readonly StoredNotification[]): Promise<readonly StoredNotification[]> {
    const added = notifications.filter(
      ({ userId, key }) => !this.kept.some((kept) => kept.userId === userId && kept.key === key)
    )
    this.kept.push(...added)
    return Promise.resolve(added)
  }

  page(userId: string, size: number, after?: NotificationCursor): Promise<readonly StoredNotification[]> {
    const older = ({ at, id }: StoredNotification): boolean =>
      after === undefined || at < after.at || (at.getTime() === after.at.getTime() && id < after.id)
    return Promise.resolve(
      this.kept
        .filter((each) => each.userId === userId && older(each))
        .sort((a, b) => b.at.getTime() - a.at.getTime() || b.id.localeCompare(a.id))
        .slice(0, size)
    )
  }

  unread(userId: string): Promise<number> {
    return Promise.resolve(this.kept.filter((each) => each.userId === userId && each.readAt === null).length)
  }

  markRead(userId: string, id: string, at: Date): Promise<boolean> {
    const found = this.kept.findIndex((each) => each.userId === userId && each.id === id)
    const kept = this.kept[found]
    if (kept === undefined) return Promise.resolve(false)
    this.kept[found] = { ...kept, readAt: kept.readAt ?? at }
    return Promise.resolve(true)
  }

  async markAllRead(userId: string, at: Date): Promise<void> {
    for (const each of this.kept.filter((kept) => kept.userId === userId)) await this.markRead(userId, each.id, at)
  }
}

/** Records who was told what; `admins` holds what was told to the admins. */
export class RecordingNotifier implements Notifier {
  readonly told: (Notice & { readonly userId: string })[] = []
  readonly admins: Notice[] = []

  tell(userId: string, notice: Notice): Promise<void> {
    this.told.push({ userId, ...notice })
    return Promise.resolve()
  }

  tellAdmins(notice: Notice): Promise<void> {
    this.admins.push(notice)
    return Promise.resolve()
  }
}
