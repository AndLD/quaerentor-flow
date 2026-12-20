import type { NoticeParams, NotificationKind } from '@quaerentor/kernel'
import type { Database } from '../../database/index.js'
import type {
  NotificationCursor,
  NotificationRepository,
  StoredNotification
} from '../application/notification-repository.js'

interface Row {
  readonly id: string
  readonly userId: string
  readonly kind: string
  readonly params: unknown
  readonly key: string
  readonly at: Date
  readonly readAt: Date | null
}

const notificationOf = ({ kind, params, ...row }: Row): StoredNotification => ({
  ...row,
  // The store holds what this module wrote
  kind: kind as NotificationKind,
  params: params as NoticeParams
})

export class PrismaNotificationRepository implements NotificationRepository {
  constructor(private readonly database: Database) {}

  async add(notifications: readonly StoredNotification[]): Promise<readonly StoredNotification[]> {
    const rows = await this.database.notification.createManyAndReturn({
      data: notifications.map((notification) => ({ ...notification, params: { ...notification.params } })),
      skipDuplicates: true
    })
    return rows.map(notificationOf)
  }

  async page(userId: string, size: number, after?: NotificationCursor): Promise<readonly StoredNotification[]> {
    const rows = await this.database.notification.findMany({
      where: {
        userId,
        ...(after && { OR: [{ at: { lt: after.at } }, { at: after.at, id: { lt: after.id } }] })
      },
      orderBy: [{ at: 'desc' }, { id: 'desc' }],
      take: size
    })
    return rows.map(notificationOf)
  }

  unread(userId: string): Promise<number> {
    return this.database.notification.count({ where: { userId, readAt: null } })
  }

  async markRead(userId: string, id: string, at: Date): Promise<boolean> {
    await this.database.notification.updateMany({ where: { id, userId, readAt: null }, data: { readAt: at } })
    return (await this.database.notification.count({ where: { id, userId } })) > 0
  }

  async deleteBefore(before: Date): Promise<number> {
    return (await this.database.notification.deleteMany({ where: { at: { lt: before } } })).count
  }

  async beginAlarm(name: string, at: Date): Promise<boolean> {
    const { count } = await this.database.ongoingAlarm.createMany({ data: [{ name, since: at }], skipDuplicates: true })
    return count > 0
  }

  async endAlarm(name: string): Promise<boolean> {
    return (await this.database.ongoingAlarm.deleteMany({ where: { name } })).count > 0
  }

  async markAllRead(userId: string, at: Date): Promise<void> {
    await this.database.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: at } })
  }
}
