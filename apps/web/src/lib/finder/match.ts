/** The matching of the header's search: pure, so that the server's tests and the browser use the same rules (I-246). */

/** A part of a text, to be marked when it is shown. */
export interface Span {
  readonly from: number
  readonly to: number
}

/** The texts that an entry is found by, with the weight of each. */
export interface Searchable {
  readonly name: string
  readonly trail: readonly string[]
  readonly text: string
  readonly words: string
}

export interface Hit {
  readonly score: number
  /** The parts of the name that matched, to mark. */
  readonly marks: readonly Span[]
}

const NAME_WEIGHT = 6
const WORDS_WEIGHT = 4
const TRAIL_WEIGHT = 2
const TEXT_WEIGHT = 1

/** The most that a word may differ at its end, by one word's ending or another's. */
const ENDING = 3

/**
 * One letter as it is compared: in lower case, with no accent and no mark, and the letters that a language writes by habit as another written
 * as it (ґ as г, ß as s; ё and й fall to е and и with their marks). One letter always stays one letter, so that a span of the normal text is a span of the original.
 */
function letterOf(character: string): string {
  const lower = character.toLowerCase()
  const bare = lower.normalize('NFD').replace(/\p{M}/gu, '')
  const first = bare.length === 0 ? lower : (bare[0] ?? lower)
  switch (first) {
    case 'ґ':
      return 'г'
    case 'ß':
      return 's'
    case 'ł':
      return 'l'
    case 'ø':
      return 'o'
    case 'æ':
      return 'a'
    case 'œ':
      return 'o'
    case '’':
    case 'ʼ':
      return "'"
    default:
      return first
  }
}

const normalized = (text: string): string => Array.from(text, letterOf).join('')

const isLetter = (character: string): boolean => /[\p{L}\p{N}]/u.test(character)

interface Word {
  readonly text: string
  readonly from: number
  readonly to: number
}

/** The words of a text in normal form, each with where it stands in the text; an apostrophe inside a word stays out of it. */
function wordsOf(text: string): Word[] {
  const found: Word[] = []
  const characters = Array.from(normalized(text))
  let start = -1
  let word = ''
  characters.forEach((character, index) => {
    if (isLetter(character)) {
      if (start < 0) start = index
      word += character
      return
    }
    if (character === "'" && start >= 0) return
    if (start >= 0) found.push({ text: word, from: start, to: index })
    start = -1
    word = ''
  })
  if (start >= 0) found.push({ text: word, from: start, to: characters.length })
  return found
}

/** Whether two words are one slip apart: one letter changed, missing, added, or two neighbours swapped. */
function oneSlipApart(left: string, right: string): boolean {
  if (Math.abs(left.length - right.length) > 1) return false
  let at = 0
  while (at < left.length && at < right.length && left[at] === right[at]) at++
  if (at === left.length && at === right.length) return true
  const restLeft = left.slice(at)
  const restRight = right.slice(at)
  if (restLeft.length === restRight.length) {
    if (restLeft.slice(1) === restRight.slice(1)) return true
    return (
      restLeft.length >= 2 &&
      restLeft[0] === restRight[1] &&
      restLeft[1] === restRight[0] &&
      restLeft.slice(2) === restRight.slice(2)
    )
  }
  return restLeft.length > restRight.length ? restLeft.slice(1) === restRight : restRight.slice(1) === restLeft
}

const commonPrefix = (left: string, right: string): number => {
  let at = 0
  while (at < left.length && at < right.length && left[at] === right[at]) at++
  return at
}

/**
 * How well one typed word matches one word of a text, and how much of the text's word to mark: a prefix is the best (the word is being typed),
 * then a word that differs only by its ending (`channels` for `channel`, `канали` for `каналів`), then one slip of the letters.
 */
function closeness(typed: string, word: Word): { score: number; marked: number } | null {
  const target = word.text
  if (target.startsWith(typed)) return { score: 3, marked: typed.length }
  const shared = commonPrefix(typed, target)
  const shorter = Math.min(typed.length, target.length)
  if (shared >= 3 && shared >= shorter - 1 && typed.length - shared <= ENDING && target.length - shared <= ENDING + 1) {
    return { score: 2, marked: Math.min(shared, word.to - word.from) }
  }
  if (typed.length >= 4 && oneSlipApart(typed, target))
    return { score: 1, marked: Math.min(typed.length, word.to - word.from) }
  // A slip in a word that is still being typed: compared with the same number of letters of the word
  if (typed.length >= 5 && oneSlipApart(typed, target.slice(0, typed.length)))
    return { score: 1, marked: Math.min(typed.length, word.to - word.from) }
  return null
}

interface Found {
  readonly score: number
  readonly span: Span
}

/** The best match of a typed word among the words of a text. */
function bestIn(typed: string, words: readonly Word[]): Found | null {
  let best: Found | null = null
  for (const word of words) {
    const close = closeness(typed, word)
    if (close !== null && (best === null || close.score > best.score))
      best = { score: close.score, span: { from: word.from, to: word.from + close.marked } }
  }
  return best
}

/** The typed words of a query, in normal form. */
export const typedWordsOf = (query: string): string[] => wordsOf(query).map(({ text }) => text)

/**
 * How an entry matches a query, or none. Every typed word must be found in the entry; its name weighs most, then the other words that people use
 * for it, then the path to it, then the words of its description. A query that is only spaces matches nothing.
 */
export function match(query: string, entry: Searchable): Hit | null {
  const typed = typedWordsOf(query)
  if (typed.length === 0) return null
  const name = wordsOf(entry.name)
  const words = wordsOf(entry.words)
  const trail = wordsOf(entry.trail.join(' '))
  const text = wordsOf(entry.text)
  let score = 0
  const marks: Span[] = []
  for (const word of typed) {
    const inName = bestIn(word, name)
    const found: number[] = []
    if (inName !== null) {
      found.push(NAME_WEIGHT * inName.score)
      marks.push(inName.span)
    }
    const inWords = bestIn(word, words)
    if (inWords !== null) found.push(WORDS_WEIGHT * inWords.score)
    const inTrail = bestIn(word, trail)
    if (inTrail !== null) found.push(TRAIL_WEIGHT * inTrail.score)
    const inText = bestIn(word, text)
    if (inText !== null) found.push(TEXT_WEIGHT * inText.score)
    if (found.length === 0) return null
    score += Math.max(...found)
  }
  return { score, marks: merged(marks) }
}

/** The marks in order, with those that touch or overlap made one. */
function merged(spans: readonly Span[]): Span[] {
  const sorted = [...spans].sort((a, b) => a.from - b.from)
  const joined: Span[] = []
  for (const span of sorted) {
    const last = joined[joined.length - 1]
    if (last !== undefined && span.from <= last.to)
      joined[joined.length - 1] = { from: last.from, to: Math.max(last.to, span.to) }
    else joined.push(span)
  }
  return joined
}

/** A text cut into the parts to mark and the parts between, in order, for a name that matched. */
export function piecesOf(text: string, marks: readonly Span[]): { text: string; marked: boolean }[] {
  const characters = Array.from(text)
  const pieces: { text: string; marked: boolean }[] = []
  let at = 0
  for (const { from, to } of marks) {
    if (from > at) pieces.push({ text: characters.slice(at, from).join(''), marked: false })
    pieces.push({ text: characters.slice(from, to).join(''), marked: true })
    at = to
  }
  if (at < characters.length) pieces.push({ text: characters.slice(at).join(''), marked: false })
  return pieces
}
