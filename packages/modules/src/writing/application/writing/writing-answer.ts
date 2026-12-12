import { z } from 'zod'

import {
  type Highlight,
  HIGHLIGHT_LIMIT,
  HighlightKind,
  isEmoji,
  type ItemWriting,
  type MarkedText,
  type PostWriting
} from '../../domain/post-writing.js'

/** The highlights of a text as the model answers them: its numbers and its dates, each as the text writes it. */
interface AnswerHighlights {
  readonly numbers: readonly string[]
  readonly dates: readonly string[]
}

/** The model's writing for one item, by its reference. */
export interface WritingAnswerItem extends AnswerHighlights {
  readonly ref: string
  readonly emoji: string | null
}

/** The model's answer to the writing of a post (task 6.11). */
export interface WritingAnswer {
  readonly items: readonly WritingAnswerItem[]
  readonly summary: (AnswerHighlights & { readonly text: string }) | null
}

/** Why an item has no emoji of its own after a request (I-17). */
export const EmojiGap = {
  /** The answer left the item out. */
  LeftOut: 'leftOut',
  /** The answer gave the item no emoji. */
  NoEmoji: 'noEmoji',
  /** The answer gave something that is not exactly one emoji. */
  NotOneEmoji: 'notOneEmoji',
  /** The request for the item gave no usable answer. */
  RequestFailed: 'requestFailed'
} as const
export type EmojiGap = (typeof EmojiGap)[keyof typeof EmojiGap]

/** The items of `refs` that the answer gives no emoji, each with why; an item answered twice is judged by its first answer. */
export function emojiGaps(answer: WritingAnswer, refs: readonly string[]): Map<string, EmojiGap> {
  const gaps = new Map<string, EmojiGap>()
  for (const ref of refs) {
    const answered = answer.items.find((item) => item.ref === ref)
    const emoji = answered?.emoji?.trim() ?? ''
    if (answered === undefined) {
      gaps.set(ref, EmojiGap.LeftOut)
    } else if (emoji === '') {
      gaps.set(ref, EmojiGap.NoEmoji)
    } else if (!isEmoji(emoji)) {
      gaps.set(ref, EmojiGap.NotOneEmoji)
    }
  }
  return gaps
}

/** The most characters of a summary; a longer one is left out. */
export const SUMMARY_LENGTH = 300

/**
 * The schema of the answer to the writing of a post. The values, the references included, are checked when read, so that one bad value costs
 * only itself (I-29).
 */
export function writingAnswerSchema(): z.ZodType<WritingAnswer> {
  const highlights = { numbers: z.array(z.string()), dates: z.array(z.string()) }
  return z.object({
    items: z.array(z.object({ ref: z.string(), emoji: z.string().nullable(), ...highlights })),
    summary: z.object({ text: z.string(), ...highlights }).nullable()
  })
}

/**
 * What the model wrote for the items of the request (`titles`, by reference) and for the summary, read leniently: an item answered twice keeps
 * its first answer, an emoji that is not exactly one emoji is left out (the item shows the template's), a highlight that its text does not
 * hold is left out, at most `HIGHLIGHT_LIMIT` per text (a number and a date in turn), and a summary that is empty or over `SUMMARY_LENGTH`
 * characters is left out, as it is when `withSummary` is false.
 */
export function readWriting(
  answer: WritingAnswer,
  titles: ReadonlyMap<string, { readonly id: string; readonly title: string }>,
  withSummary: boolean
): PostWriting {
  const items = new Map<string, ItemWriting>()
  for (const answered of answer.items) {
    const item = titles.get(answered.ref)
    if (item === undefined || items.has(item.id)) {
      continue
    }
    const emoji = answered.emoji?.trim() ?? ''
    const highlights = highlightsOf(item.title, answered)
    items.set(item.id, isEmoji(emoji) ? { emoji, highlights } : { highlights })
  }
  const summary = withSummary ? summaryOf(answer.summary) : undefined
  return summary === undefined ? { items } : { items, summary }
}

function summaryOf(answer: WritingAnswer['summary']): MarkedText | undefined {
  const text = answer?.text.trim() ?? ''
  if (answer === null || text === '' || text.length > SUMMARY_LENGTH) {
    return undefined
  }
  return { text, highlights: highlightsOf(text, answer) }
}

/** The highlights the text holds, a number and a date in turn so that both kinds show, at most `HIGHLIGHT_LIMIT`. */
function highlightsOf(text: string, answer: AnswerHighlights): Highlight[] {
  const found = (parts: readonly string[], kind: HighlightKind): Highlight[] =>
    parts
      .map((part) => ({ kind, text: part.trim() }))
      .filter((highlight) => highlight.text !== '' && text.includes(highlight.text))
  const numbers = found(answer.numbers, HighlightKind.Number)
  const dates = found(answer.dates, HighlightKind.Date)
  return Array.from({ length: Math.max(numbers.length, dates.length) }, (_none, index) => [
    numbers[index],
    dates[index]
  ])
    .flat()
    .filter((highlight) => highlight !== undefined)
    .slice(0, HIGHLIGHT_LIMIT)
}
