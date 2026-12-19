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
}
