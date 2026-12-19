import { z } from 'zod'

import { type Correction, correctionOf, refusalOf } from '../answer-corrections.js'

/** One event of the model's answer: the new candidates that report it, and the stored item of the same event, or null. */
export interface EventAnswerItem {
  readonly refs: readonly string[]
  readonly storedRef: string | null
}

export interface EventAnswer {
  readonly events: readonly EventAnswerItem[]
}

/** An event read from the answer and checked against the request: its new candidates, at least one, and its stored item or null. */
export interface Event<Candidate> {
  readonly members: readonly [Candidate, ...Candidate[]]
  readonly storedRef: string | null
}

/** The mistakes of a grouping that are corrected (I-29). */
export const EventCorrection = {
  /** A stored item among the new ones of an event: it is the event's stored item when it has no other. */
  StoredAmongNew: 'storedAmongNew',
  /** A reference that names no item of the request: left out. */
  UnknownRef: 'unknownRef',
  /** An item already in an earlier event: it stays in that one. */
  RepeatedRef: 'repeatedRef',
  /** A stored reference that names no stored item: the event has none. */
  UnknownStoredRef: 'unknownStoredRef',
  /** An event left with no new item: left out. */
  EmptyEvent: 'emptyEvent',
  /** A new item in no event: an event of its own. */
  Unplaced: 'unplaced'
} as const
export type EventCorrection = (typeof EventCorrection)[keyof typeof EventCorrection]

/** The events an answer gives, in its order, what was corrected in it, and why it is refused when too much of it is missing. */
export interface ReadEvents<Candidate> {
  readonly events: readonly Event<Candidate>[]
  readonly corrections: readonly Correction<EventCorrection>[]
  readonly refusal?: string
}

/** The text Gemini writes at times where the schema allows a string or null and it means null (seen with 500 stored items, I-14). */
const NULL_AS_TEXT = 'null'

/**
 * The events of `answer` for the new candidates of the request, by reference, with its mistakes corrected as `EventCorrection` says; the text
 * "null" for a stored reference is read as null. It is refused when more than a fifth of the new candidates is in no event.
 */
export function readEventAnswer<Candidate>(
  answer: EventAnswer,
  candidates: ReadonlyMap<string, Candidate>,
  storedRefs: ReadonlySet<string>
): ReadEvents<Candidate> {
  const events: Event<Candidate>[] = []
  const corrections: Correction<EventCorrection>[] = []
  const placed = new Set<string>()
  const correct = (kind: EventCorrection, ref: string): void => {
    corrections.push(correctionOf(kind, ref))
  }
  answer.events.forEach((event, index) => {
    const members: Candidate[] = []
    const given = event.storedRef === NULL_AS_TEXT ? null : event.storedRef
    let storedRef = given !== null && storedRefs.has(given) ? given : null
    if (given !== null && storedRef === null) {
      correct(EventCorrection.UnknownStoredRef, given)
    }
    for (const ref of event.refs) {
      const candidate = candidates.get(ref)
      if (candidate === undefined) {
        if (storedRefs.has(ref)) {
          correct(EventCorrection.StoredAmongNew, ref)
          storedRef ??= ref
        } else {
          correct(EventCorrection.UnknownRef, ref)
        }
      } else if (placed.has(ref)) {
        correct(EventCorrection.RepeatedRef, ref)
      } else {
        placed.add(ref)
        members.push(candidate)
      }
    }
    const [first, ...rest] = members
    if (first === undefined) {
      correct(EventCorrection.EmptyEvent, `event ${String(index + 1)}`)
    } else {
      events.push({ members: [first, ...rest], storedRef })
    }
  })
  let unplaced = 0
  for (const [ref, candidate] of candidates) {
    if (!placed.has(ref)) {
      unplaced += 1
      correct(EventCorrection.Unplaced, ref)
      events.push({ members: [candidate], storedRef: null })
    }
  }
  const refusal = refusalOf('new items are in no event', unplaced, candidates.size, corrections)
  return refusal === undefined ? { events, corrections } : { events, corrections, refusal }
}

/**
 * The schema of the answer to a grouping of `candidates` by event against the stored items `storedRefs`. Its JSON schema does not list the
 * references, so it does not grow with the request (I-14: Gemini refuses a large one); an answer that `readEventAnswer` refuses does not
 * parse (and is asked for once more).
 */
export function eventAnswerSchema(
  candidates: ReadonlyMap<string, unknown>,
  storedRefs: ReadonlySet<string>
): z.ZodType<EventAnswer> {
  return z
    .object({
      events: z.array(z.object({ refs: z.array(z.string()), storedRef: z.string().nullable() }))
    })
    .superRefine((answer, context) => {
      const { refusal } = readEventAnswer(answer, candidates, storedRefs)
      if (refusal !== undefined) {
        context.addIssue({ code: 'custom', message: refusal })
      }
    })
}
