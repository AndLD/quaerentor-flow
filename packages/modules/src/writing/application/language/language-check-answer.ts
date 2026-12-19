import { z } from 'zod'

import { type Correction, correctionOf, refusalOf } from '../answer-corrections.js'

/**
 * The model's check of one text: its problems (none when it is correct), when it has some the whole text corrected, and whether the text it
 * leaves (the corrected one, else the given one) is in the language of the bot. With a corrected text come the numbers and dates to
 * highlight in it, as it writes them: the highlights of the text that the post shows (I-95).
 */
export interface TextCheck {
  readonly ref: string
  readonly problems: readonly string[]
  readonly corrected: string | null
  readonly inLanguage: boolean
  readonly numbers: readonly string[]
  readonly dates: readonly string[]
}

export interface LanguageCheckAnswer {
  readonly texts: readonly TextCheck[]
}

/** A text of the request with the model's check of it. */
export interface CheckedText<Text> {
  readonly text: Text
  readonly check: TextCheck
}

/** The mistakes of a language check that are corrected (I-29). */
export const LanguageCorrection = {
  /** A check of a reference that names no text: left out. */
  UnknownRef: 'unknownRef',
  /** A text checked again: the first check counts. */
  RepeatedRef: 'repeatedRef',
  /** A text the answer does not check: it counts as not in the language, so the second check reads it, and else it is left out. */
  Unchecked: 'unchecked'
} as const
export type LanguageCorrection = (typeof LanguageCorrection)[keyof typeof LanguageCorrection]

/** The check of every text of the request, in its order, what was corrected, and why the answer is refused when too much is missing. */
export interface ReadLanguageCheck<Text> {
  readonly checked: readonly CheckedText<Text>[]
  readonly corrections: readonly Correction<LanguageCorrection>[]
  readonly refusal?: string
}

/** The check of a text that the answer does not check: it is not used as it is. */
const NOT_CHECKED = {
  problems: ['the answer does not check it once'],
  corrected: null,
  inLanguage: false,
  numbers: [],
  dates: []
} as const

/**
 * The check of every text of the request, with the answer's mistakes corrected as `LanguageCorrection` says. A text that `isOptional` counts
 * as not checked also when it is checked twice. The answer is refused when more than a fifth of the texts that are not optional is unchecked.
 */
export function readLanguageCheck<Text>(
  answer: LanguageCheckAnswer,
  texts: ReadonlyMap<string, Text>,
  isOptional: (text: Text) => boolean
): ReadLanguageCheck<Text> {
  const optional = new Set([...texts].filter(([, text]) => isOptional(text)).map(([ref]) => ref))
  const checks = new Map<string, TextCheck>()
  const corrections: Correction<LanguageCorrection>[] = []
  const correct = (kind: LanguageCorrection, ref: string): void => {
    corrections.push(correctionOf(kind, ref))
  }
  for (const check of answer.texts) {
    if (!texts.has(check.ref)) {
      correct(LanguageCorrection.UnknownRef, check.ref)
    } else if (!checks.has(check.ref)) {
      checks.set(check.ref, check)
    } else {
      correct(LanguageCorrection.RepeatedRef, check.ref)
      if (optional.has(check.ref)) {
        checks.set(check.ref, { ref: check.ref, ...NOT_CHECKED })
      }
    }
  }
  const unchecked = [...texts.keys()].filter((ref) => !checks.has(ref) && !optional.has(ref))
  unchecked.forEach((ref) => {
    correct(LanguageCorrection.Unchecked, ref)
  })
  const checked = [...texts].map(([ref, text]) => ({ text, check: checks.get(ref) ?? { ref, ...NOT_CHECKED } }))
  const refusal = refusalOf('texts are not checked', unchecked.length, texts.size - optional.size, corrections)
  return refusal === undefined ? { checked, corrections } : { checked, corrections, refusal }
}

/**
 * The schema of the answer to a check of `texts`. Its JSON schema does not list the references (I-14); an answer that `readLanguageCheck`
 * refuses does not parse (and is asked for once more).
 */
export function languageCheckAnswerSchema<Text>(
  texts: ReadonlyMap<string, Text>,
  isOptional: (text: Text) => boolean
): z.ZodType<LanguageCheckAnswer> {
  return z
    .object({
      texts: z.array(
        z.object({
          ref: z.string(),
          problems: z.array(z.string()),
          corrected: z.string().nullable(),
          inLanguage: z.boolean(),
          // The model is asked for both; a missing one costs the highlights of that text alone
          numbers: z.array(z.string()).default([]),
          dates: z.array(z.string()).default([])
        })
      )
    })
    .superRefine((answer, context) => {
      const { refusal } = readLanguageCheck(answer, texts, isOptional)
      if (refusal !== undefined) {
        context.addIssue({ code: 'custom', message: refusal })
      }
    })
}
