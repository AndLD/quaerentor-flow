import type { NoticeParams, NotificationKind } from '@quaerentor/kernel'

/** A notification as it is kept. */
export interface StoredNotification {
  readonly id: string
  readonly userId: string
  readonly kind: NotificationKind
  readonly params: NoticeParams
  /** Names its event: a user has one notification of a key. */
  readonly key: string
  readonly at: Date
  readonly readAt: Date | null
}

export interface NotificationCursor {
  readonly at: Date
  readonly id: string
}

/** The notifications in the store: every read and write is of one user's own. */
export interface NotificationRepository {
  /** Adds those whose user has none of the key yet, and answers with the ones added. */
  add(notifications: readonly StoredNotification[]): Promise<readonly StoredNotification[]>
  /** The newest first, at most `size`, older than `after` when it is given. */
  page(userId: string, size: number, after?: NotificationCursor): Promise<readonly StoredNotification[]>
  unread(userId: string): Promise<number>
  /** Marks one read, keeping the time it was first read; false when the user has none of the id. */
  markRead(userId: string, id: string, at: Date): Promise<boolean>
  markAllRead(userId: string, at: Date): Promise<void>
  /** Deletes every notification made before `before`; how many. */
  deleteBefore(before: Date): Promise<number>
  /** Records that something goes on; false when it was recorded already. */
  beginAlarm(name: string, at: Date): Promise<boolean>
  /** Forgets it; false when nothing of the name went on. */
  endAlarm(name: string): Promise<boolean>
}
