/** The kinds of a highlight in a text of a post: a number or an amount (shown as code), or a deadline or a date (underlined). */
export const HighlightKind = {
  Number: 'number',
  Date: 'date'
} as const
export type HighlightKind = (typeof HighlightKind)[keyof typeof HighlightKind]

/** A part of a text to highlight, written as the text writes it. */
export interface Highlight {
  readonly kind: HighlightKind
  readonly text: string
}

/** A text with the parts of it to highlight. */
export interface MarkedText {
  readonly text: string
  readonly highlights: readonly Highlight[]
}

/** What the language model wrote for one item: its emoji (the template's when none), and the highlights of its title. */
export interface ItemWriting {
  readonly emoji?: string
  readonly highlights: readonly Highlight[]
}

/**
 * The parts of a post that the language model writes (task 6.11): each item's emoji and title highlights, by the item's id, the summary
 * at the top of the post, and the text of the footer's generated line (task 6.14). Every part is optional: the post is written without it.
 */
export interface PostWriting {
  readonly items: ReadonlyMap<string, ItemWriting>
  readonly summary?: MarkedText
  readonly generatedText?: string
}

/** A post with nothing the model wrote. */
export const NO_WRITING: PostWriting = { items: new Map() }

/** The most highlights in one text, so that a line stays readable. */
export const HIGHLIGHT_LIMIT = 3

/** The highlights of a text as the model answers them: its numbers and its dates, each as the text writes it. */
export interface AnswerHighlights {
  readonly numbers: readonly string[]
  readonly dates: readonly string[]
}

/** The highlights the text holds, a number and a date in turn so that both kinds show, at most `HIGHLIGHT_LIMIT`. */
export function highlightsOf(text: string, { numbers, dates }: AnswerHighlights): Highlight[] {
  const found = (parts: readonly string[], kind: HighlightKind): Highlight[] =>
    parts
      .map((part) => ({ kind, text: part.trim() }))
      .filter((highlight) => highlight.text !== '' && text.includes(highlight.text))
  const foundNumbers = found(numbers, HighlightKind.Number)
  const foundDates = found(dates, HighlightKind.Date)
  return Array.from({ length: Math.max(foundNumbers.length, foundDates.length) }, (_none, index) => [
    foundNumbers[index],
    foundDates[index]
  ])
    .flat()
    .filter((highlight) => highlight !== undefined)
    .slice(0, HIGHLIGHT_LIMIT)
}

/** One emoji: a flag (two regional indicators), or a pictograph with its variation selector, skin tone and joined pictographs. */
const EMOJI =
  /^(?:\p{Regional_Indicator}{2}|\p{Extended_Pictographic}(?:️|\p{Emoji_Modifier}|‍\p{Extended_Pictographic}️?)*)$/u

/** Whether the text is exactly one emoji. */
export function isEmoji(text: string): boolean {
  return EMOJI.test(text)
}

/** A piece of a text: plain, or highlighted as `kind`. */
export interface TextSegment {
  readonly text: string
  readonly kind?: HighlightKind
}

/**
 * The text cut into the pieces its highlights mark: each highlight marks its first occurrence that overlaps no earlier highlight, a highlight
 * not found is left out, and at most `HIGHLIGHT_LIMIT` are marked. The pieces joined are the text.
 */
export function segmentsOf(marked: MarkedText): TextSegment[] {
  const spans: { readonly start: number; readonly end: number; readonly kind: HighlightKind }[] = []
  for (const highlight of marked.highlights) {
    if (spans.length === HIGHLIGHT_LIMIT) {
      break
    }
    const start = freeOccurrence(marked.text, highlight.text, spans)
    if (start !== undefined) {
      spans.push({ start, end: start + highlight.text.length, kind: highlight.kind })
    }
  }
  spans.sort((first, second) => first.start - second.start)
  const segments: TextSegment[] = []
  let at = 0
  for (const span of spans) {
    if (span.start > at) {
      segments.push({ text: marked.text.slice(at, span.start) })
    }
    segments.push({ text: marked.text.slice(span.start, span.end), kind: span.kind })
    at = span.end
  }
  if (at < marked.text.length) {
    segments.push({ text: marked.text.slice(at) })
  }
  return segments
}

/** The start of the first occurrence of `part` in `text` that overlaps none of `taken`; undefined for an empty part or none. */
function freeOccurrence(
  text: string,
  part: string,
  taken: readonly { readonly start: number; readonly end: number }[]
): number | undefined {
  if (part.trim() === '') {
    return undefined
  }
  for (let start = text.indexOf(part); start !== -1; start = text.indexOf(part, start + 1)) {
    const end = start + part.length
    if (taken.every((span) => end <= span.start || start >= span.end)) {
      return start
    }
  }
  return undefined
}
