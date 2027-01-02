import { NOTIFICATION_KIND, type NotificationKind, type NoticeParams, type Notifier } from '@quaerentor/kernel'
import type { NoticeAudience } from './notice-audience.js'

export const NOTICES = Symbol('Notices')

/** How many accounts are read from the store at once, and how many are told at once. */
export const NOTICE_PAGE_SIZE = 200
export const NOTICE_PARALLEL = 20

/**
 * The text of a notice in each language of the website: Ukrainian and English always, and each of the others when an admin wrote it. A person who
 * reads a language with no text reads the one that the order of the service gives (the contracts' `textInLanguage`; task 26.5).
 */
export interface NoticeText {
  readonly uk: string
  readonly en: string
  readonly ru?: string | undefined
  readonly fr?: string | undefined
  readonly de?: string | undefined
  readonly pl?: string | undefined
}

/** The parameters that tell a text in each language it was written in: a language with none is left out, so that the reader falls back and never reads an empty text. */
export function writtenIn(texts: Readonly<Record<string, string | undefined>>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(texts).flatMap(([language, text]) => (text === undefined || text === '' ? [] : [[language, text]]))
  )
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

  /**
   * Tells every active account; how many were handed the notice. A notice of the same id told again adds nothing for those who have it. `email` is the box
   * "Also by email" of the form (I-253): none follows the switch of the emails to every user.
   */
  send(id: string, texts: NoticeText, email?: boolean): Promise<number> {
    return this.tellAll(NOTIFICATION_KIND.AdminNotice, writtenIn({ ...texts }), noticeKeyOf(id), email)
  }

  /**
   * Tells every active account an event of the service (the notice of an admin, a maintenance): how many were handed it. The same key told
   * again adds nothing for those who have it, so that a pass that failed halfway may be run again. `email` is what the sending chose of its email
   * (I-253): true sends it whatever the switch says, false sends none, none follows the switch.
   */
  async tellAll(kind: NotificationKind, params: NoticeParams, key: string, email?: boolean): Promise<number> {
    const notice = { kind, params, key, ...(email !== undefined && { email }) }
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
