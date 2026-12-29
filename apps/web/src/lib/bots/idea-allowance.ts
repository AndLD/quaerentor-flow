import { type IdeaAllowance, type Limit, UNLIMITED } from '@quaerentor/contracts'

const MINUTE_MS = 60_000

/** What the page says of the suggestions left, and whether the press may be made. */
export type AllowanceNote =
  /** The user may make no more bots than they have suggestions left, so the bots end first: nothing is said. */
  | { readonly kind: 'hidden' }
  /** How many are left, of how many, and when all are back: the one line under the field. */
  | { readonly kind: 'line' }
  /** None are left in the window: the page says when they are back, and the way to a bot by hand. */
  | { readonly kind: 'none'; readonly byHand: boolean }
  /** The service's own are used up for a user who has no key: none for now, a key of their own opens them. */
  | { readonly kind: 'service'; readonly byHand: boolean }

/** The bots a user may still make, `Infinity` where their plan sets no limit. */
export function botsLeftOf(limit: Limit, used: number): number {
  return limit === UNLIMITED ? Number.POSITIVE_INFINITY : Math.max(0, limit - used)
}

/**
 * What the page says (I-237). The line stands only while the user may still make more bots than they have suggestions left; with the same
 * number or fewer the bots end first and the line would promise what they cannot use. None left, and the service's own used up, are said whatever the
 * bots left are, since the button cannot be pressed then; the way to a bot by hand is offered while a bot may be made.
 */
export function allowanceNoteOf(allowance: IdeaAllowance, botsLeft: number): AllowanceNote {
  const byHand = botsLeft > 0
  if (allowance.left === 0) return { kind: 'none', byHand }
  if (allowance.serviceUsedUp) return { kind: 'service', byHand }
  return botsLeft > allowance.left ? { kind: 'line' } : { kind: 'hidden' }
}

/** Whether a request may be made now: the field is typed in and kept either way. */
export const mayAsk = (note: AllowanceNote): boolean => note.kind === 'hidden' || note.kind === 'line'

/** The moment when all are back, in the words of the user's own time zone. */
export interface ResetWords {
  /** The calendar day of the reset in the user's time zone, counted from the day it is now there. */
  readonly day: 'today' | 'tomorrow'
  /** The time of day, with the zone's offset, as every time of the website is written (I-132). */
  readonly time: string
  /** The time to it, rounded up to the minute. */
  readonly hours: number
  readonly minutes: number
}

const dayOf = (at: number, timeZone: string): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at)

/** The time of day in the user's zone with its offset after it, as `useZonedTime` writes it, without the date. */
function clockOf(at: number, timeZone: string, locale: string): string {
  const zoned = (options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat =>
    new Intl.DateTimeFormat(locale, { timeZone, ...options })
  const offset = zoned({ timeZoneName: 'shortOffset' })
    .formatToParts(at)
    .filter((part) => part.type === 'timeZoneName')
    .map((part) => part.value)
    .join('')
  return `${zoned({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(at)} ${offset}`
}

/** When all are back, and in how long: the only thing the page works out of its own. */
export function resetWordsOf(resetsAt: string, now: number, timeZone: string, locale: string): ResetWords {
  const at = new Date(resetsAt).getTime()
  const left = Math.max(0, Math.ceil((at - now) / MINUTE_MS))
  return {
    day: dayOf(at, timeZone) === dayOf(now, timeZone) ? 'today' : 'tomorrow',
    time: clockOf(at, timeZone, locale),
    hours: Math.floor(left / 60),
    minutes: left % 60
  }
}
