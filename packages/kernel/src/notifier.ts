import type { NotificationKind } from './notification-terms.js'

/** What a notification says of its event: the pages make their words from the kind and these, so no text and no secret is stored. */
export type NoticeParams = Readonly<Record<string, string | number>>

export interface Notice {
  readonly kind: NotificationKind
  readonly params?: NoticeParams
  /** Names the event, so that the same event told again adds nothing; a notice without one is new each time. */
  readonly key?: string
}

/** How an event becomes a notification (record 0002). Neither call fails the work that raised the event. */
export interface Notifier {
  tell(userId: string, notice: Notice): Promise<void>
  /** Tells every admin whose roles let them act on the event. */
  tellAdmins(notice: Notice): Promise<void>
  /** Tells the admins of something that goes on, once until it ends: `name` names it (task 15.7). */
  raise(name: string, notice: Notice): Promise<void>
  /** Says in the alarm chat that what was raised by `name` has ended; nothing when it was not raised. */
  end(name: string, notice: Notice): Promise<void>
  /** Tells a user of something that goes on, once until `settle` says that it ended: `name` names it. */
  tellOngoing(userId: string, name: string, notice: Notice): Promise<void>
  /** Ends what `tellOngoing` told of, so that the next time is told anew; nothing when it was not told. */
  settle(userId: string, name: string): Promise<void>
}

/** What the names of a user's ongoing things start with, so that the erasure of the account forgets them. */
export const ongoingOfUser = (userId: string): string => `user:${userId}:`
