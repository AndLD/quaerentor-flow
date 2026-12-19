import { z } from 'zod'

import { Importance } from '../../domain/importance.js'
import type { SearchCriteria } from '../../domain/search-criteria.js'
import { SELECTION_VERDICTS, SelectionVerdict } from '../../domain/selection-verdict.js'
import type { TopicPlacement } from '../../domain/topic-placement.js'
import { type Correction, correctionOf, refusalOf } from '../answer-corrections.js'

/** The model's judgement of one candidate, as it answers it (design record 0001): the fields a verdict does not use are null. */
export interface SelectionAnswerItem {
  readonly ref: string
  readonly verdict: SelectionVerdict
  readonly topicId: string | null
  readonly partId: string | null
  readonly importance: number | null
  readonly excludedGroup: string | null
}

export interface SelectionAnswer {
  readonly items: readonly SelectionAnswerItem[]
}

/** A judgement of one candidate, read from the answer and checked against the request. */
export type Judgement<Candidate> =
  | {
      readonly verdict: typeof SelectionVerdict.Keep
      readonly candidate: Candidate
      readonly placement: TopicPlacement
      readonly importance: number
    }
  | { readonly verdict: typeof SelectionVerdict.Excluded; readonly candidate: Candidate; readonly group: string }
  | { readonly verdict: typeof SelectionVerdict.OutOfScope; readonly candidate: Candidate }

/** The mistakes of a selection that are corrected (I-29). */
export const SelectionCorrection = {
  /** A judgement of a reference that names no candidate: left out. */
  UnknownRef: 'unknownRef',
  /** A candidate judged again: the first judgement counts. */
  RepeatedRef: 'repeatedRef',
  /** A kept candidate with no topic of the criteria or no importance, or an excluded one with no group: as if it was not judged. */
  InvalidJudgement: 'invalidJudgement',
  /** A candidate the answer does not judge. */
  Unjudged: 'unjudged'
} as const
export type SelectionCorrection = (typeof SelectionCorrection)[keyof typeof SelectionCorrection]

/**
 * The judgements an answer gives, in the order of the answer, the candidates it leaves without one, in the order of the request, what was
 * corrected in it, and why it is refused when too much of it is missing.
 */
export interface ReadSelection<Candidate> {
  readonly judgements: readonly Judgement<Candidate>[]
  readonly unjudged: readonly Candidate[]
  readonly corrections: readonly Correction<SelectionCorrection>[]
  readonly refusal?: string
}

/**
 * The judgements of `answer` for the candidates of the request, by reference, with its mistakes corrected as `SelectionCorrection` says. It is
 * refused when more than a fifth of the candidates is left without a judgement.
 */
export function readSelectionAnswer<Candidate>(
  answer: SelectionAnswer,
  candidates: ReadonlyMap<string, Candidate>,
  criteria: SearchCriteria
): ReadSelection<Candidate> {
  const judgements: Judgement<Candidate>[] = []
  const corrections: Correction<SelectionCorrection>[] = []
  const answered = new Set<string>()
  const judged = new Set<string>()
  const correct = (kind: SelectionCorrection, ref: string): void => {
    corrections.push(correctionOf(kind, ref))
  }
  for (const item of answer.items) {
    const candidate = candidates.get(item.ref)
    if (candidate === undefined) {
      correct(SelectionCorrection.UnknownRef, item.ref)
    } else if (answered.has(item.ref)) {
      correct(SelectionCorrection.RepeatedRef, item.ref)
    } else {
      answered.add(item.ref)
      const judgement = judge(item, candidate, criteria)
      if (judgement === undefined) {
        correct(SelectionCorrection.InvalidJudgement, item.ref)
      } else {
        judged.add(item.ref)
        judgements.push(judgement)
      }
    }
  }
  const unjudged: Candidate[] = []
  for (const [ref, candidate] of candidates) {
    if (!judged.has(ref)) {
      unjudged.push(candidate)
      if (!answered.has(ref)) {
        correct(SelectionCorrection.Unjudged, ref)
      }
    }
  }
  const refusal = refusalOf('candidates have no judgement', unjudged.length, candidates.size, corrections)
  const read = { judgements, unjudged, corrections }
  return refusal === undefined ? read : { ...read, refusal }
}

/** The judgement of one item; undefined for one that is wrong in itself. */
function judge<Candidate>(
  item: SelectionAnswerItem,
  candidate: Candidate,
  criteria: SearchCriteria
): Judgement<Candidate> | undefined {
  switch (item.verdict) {
    case SelectionVerdict.Keep: {
      const placement = criteria.include.find(
        (topic) => topic.topicId === item.topicId && (topic.partId ?? null) === item.partId
      )
      if (placement === undefined || item.importance === null) {
        return undefined
      }
      return {
        verdict: SelectionVerdict.Keep,
        candidate,
        placement:
          placement.partId === undefined
            ? { topicId: placement.topicId }
            : { topicId: placement.topicId, partId: placement.partId },
        importance: item.importance
      }
    }
    case SelectionVerdict.Excluded: {
      const group = criteria.exclude.find((excluded) => excluded.group === item.excludedGroup)
      return group === undefined ? undefined : { verdict: SelectionVerdict.Excluded, candidate, group: group.group }
    }
    case SelectionVerdict.OutOfScope:
      return { verdict: SelectionVerdict.OutOfScope, candidate }
  }
}

/**
 * The schema of the answer to a selection of `refs` under `criteria`: the topics, the parts and the groups are listed in its JSON
 * schema, so the model is told them, and the references are not, so it does not grow with the candidates (I-14); an answer that
 * `readSelectionAnswer` refuses does not parse (and is asked for once more).
 */
export function selectionAnswerSchema(
  candidates: ReadonlyMap<string, unknown>,
  criteria: SearchCriteria
): z.ZodType<SelectionAnswer> {
  return z
    .object({
      items: z.array(
        z.object({
          ref: z.string(),
          verdict: z.enum(SELECTION_VERDICTS),
          topicId: nullableOneOf(criteria.include.map((topic) => topic.topicId)),
          partId: nullableOneOf(
            criteria.include.flatMap((topic) => (topic.partId === undefined ? [] : [topic.partId]))
          ),
          importance: z.int().min(Importance.Lowest).max(Importance.Highest).nullable(),
          excludedGroup: nullableOneOf(criteria.exclude.map((excluded) => excluded.group))
        })
      )
    })
    .superRefine((answer, context) => {
      const { refusal } = readSelectionAnswer(answer, candidates, criteria)
      if (refusal !== undefined) {
        context.addIssue({ code: 'custom', message: refusal })
      }
    })
}

/** One of `values` or null; only null when there are no values, since an empty list of choices is no schema. */
function nullableOneOf(values: readonly string[]): z.ZodType<string | null> {
  const distinct = [...new Set(values)]
  return distinct.length === 0 ? z.null() : z.enum(distinct).nullable()
}
