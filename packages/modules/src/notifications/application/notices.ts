import { NOTIFICATION_KIND, type NotificationKind, type NoticeParams, type Notifier } from '@quaerentor/kernel'
import type { NoticeAudience } from './notice-audience.js'

export const NOTICES = Symbol('Notices')

/** How many accounts are read from the store at once, and how many are told at once. */
export const NOTICE_PAGE_SIZE = 200
export const NOTICE_PARALLEL = 20

/** The text of a notice in each language of the website. */
export interface NoticeText {
  readonly uk: string
  readonly en: string
  /** Written when an admin wrote it: a person in Russian reads the Ukrainian text without it. */
  readonly ru?: string | undefined
}

/** What a notice of one id is told as: the same for a person each time it is sent, so that it reaches them once. */
export const noticeKeyOf = (id: string): string => `notice-${id}`

/** An admin's notice to every user (task 15.6): each active account is told through the notifications, which follow the person's own choices. */
export class Notices {
  constructor(
    private readonly audience: NoticeAudience,
    private readonly notifier: Notifier
  ) {}

  /** How many people a notice reaches now. */
  reach(): Promise<number> {
    return this.audience.count()
  }

  /** Tells every active account; how many were handed the notice. A notice of the same id told again adds nothing for those who have it. */
  send(id: string, { uk, en, ru }: NoticeText): Promise<number> {
    return this.tellAll(NOTIFICATION_KIND.AdminNotice, { uk, en, ...(ru !== undefined && { ru }) }, noticeKeyOf(id))
  }

  /**
   * Tells every active account an event of the service (the notice of an admin, a maintenance): how many were handed it. The same key told
   * again adds nothing for those who have it, so that a pass that failed halfway may be run again.
   */
  async tellAll(kind: NotificationKind, params: NoticeParams, key: string): Promise<number> {
    const notice = { kind, params, key }
    let told = 0
    for (let after: string | undefined; ;) {
      const ids = await this.audience.idsAfter(after, NOTICE_PAGE_SIZE)
      for (let start = 0; start < ids.length; start += NOTICE_PARALLEL) {
        await Promise.all(ids.slice(start, start + NOTICE_PARALLEL).map((userId) => this.notifier.tell(userId, notice)))
      }
      told += ids.length
      after = ids.at(-1)
      if (ids.length < NOTICE_PAGE_SIZE) return told
    }
  }
}
