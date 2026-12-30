import { OUTSIDE_LIMIT_BOUNDS, type OutsideLimit } from '@quaerentor/contracts'

/** What the fields of a limit form hold: a text for each, seconds for the two ends of the pause, empty for a part that is off. */
export interface LimitFields {
  readonly pauseFrom: string
  readonly pauseTo: string
  readonly perMinute: string
  readonly perHour: string
  readonly atOnce: string
  readonly tries: string
}

/** A pause that is switched on when the source has no limit of the code: a second or two apart. */
export const SWITCH_ON_PAUSE = { fromMs: 1000, toMs: 2000 } as const

const seconds = (ms: number): string => String(ms / 1000)

/** The fields as a limit stands. */
export const fieldsOf = (limit: OutsideLimit): LimitFields => ({
  pauseFrom: limit.pause === null ? '' : seconds(limit.pause.fromMs),
  pauseTo: limit.pause === null ? '' : seconds(limit.pause.toMs),
  perMinute: limit.perMinute?.toString() ?? '',
  perHour: limit.perHour?.toString() ?? '',
  atOnce: limit.atOnce?.toString() ?? '',
  tries: limit.tries.toString()
})

/** A whole number of milliseconds from a text of seconds with at most three decimals; the text itself where it is no such number, for the schema to refuse. */
const millisecondsOf = (text: string): number | string => {
  const trimmed = text.trim().replace(',', '.')
  return /^\d+(\.\d{1,3})?$/.test(trimmed) ? Math.round(Number(trimmed) * 1000) : text
}

const countOf = (text: string): number | null | string => {
  const trimmed = text.trim()
  if (trimmed === '') return null
  return /^\d+$/.test(trimmed) ? Number(trimmed) : trimmed
}

/** The body of the route that the fields make: a part left empty is off, and what is no number is left as it is for the schema to refuse. */
export function bodyOf(fields: LimitFields): Record<string, unknown> {
  const from = fields.pauseFrom.trim()
  const to = fields.pauseTo.trim()
  return {
    // One end alone is no pause: the schema refuses a pause whose end is missing
    pause: from === '' && to === '' ? null : { fromMs: millisecondsOf(from), toMs: millisecondsOf(to) },
    perMinute: countOf(fields.perMinute),
    perHour: countOf(fields.perHour),
    atOnce: countOf(fields.atOnce),
    tries: countOf(fields.tries) ?? ''
  }
}

/** The limit that stands for "switched off": nothing holds the requests back, and the tries are kept. */
export const switchedOff = (limit: OutsideLimit): OutsideLimit => ({
  pause: null,
  perMinute: null,
  perHour: null,
  atOnce: null,
  tries: limit.tries
})

/** The limit that "switch on" sets: the code's default where it holds something back, else a short pause; the tries are kept. */
export const switchedOn = (defaultLimit: OutsideLimit, unlimitedByDefault: boolean, tries: number): OutsideLimit =>
  unlimitedByDefault
    ? { pause: { ...SWITCH_ON_PAUSE }, perMinute: null, perHour: null, atOnce: null, tries }
    : { ...defaultLimit, tries }

export const TRIES = { min: OUTSIDE_LIMIT_BOUNDS.minTries, max: OUTSIDE_LIMIT_BOUNDS.maxTries } as const
