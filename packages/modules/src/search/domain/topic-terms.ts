import type { IncludedTopic } from './search-criteria.js'

/** The endings a stem drops: the vowels, the soft sign and the й of Ukrainian inflections. */
const ENDING = /[аяіиуюеоьйїєыэё]$/
/** The shortest stem: a shorter word is matched whole, as a start of a word. */
const MIN_STEM = 4
/** The shortest word of a query that is one of its terms; shorter ones are conjunctions and prepositions. */
const MIN_QUERY_WORD = 3
const APOSTROPHES = /[’ʼ`]/g
const WORD_BREAK = /[^\p{L}\p{N}']+/u

/** The words of a text, in lower case, with the apostrophes made one. */
function wordsOf(text: string): string[] {
  return text
    .toLowerCase()
    .replace(APOSTROPHES, "'")
    .split(WORD_BREAK)
    .filter((word) => word !== '')
}

/** The stem of a word: its inflected ending dropped, up to two letters, while at least four letters stay. */
function stemOf(word: string): string {
  let stem = word
  for (let dropped = 0; dropped < 2 && stem.length > MIN_STEM && ENDING.test(stem); dropped += 1) {
    stem = stem.slice(0, -1)
  }
  return stem
}

/**
 * The terms an item of a source without a search must have one of to be a candidate of a query (task 8.3): the words of the query's
 * placement, and the words of the query whose root the queries of no other placement have (so a word every topic names, such as the country,
 * picks nothing on its own). A word of three letters or fewer of a query is left out.
 */
export function termsOf(placement: IncludedTopic, query: string, include: readonly IncludedTopic[]): string[] {
  const elsewhere = include
    .filter((other) => other !== placement)
    .flatMap((other) => other.queries.flatMap(wordsOf).map(stemOf))
  // A word of the same root counts as shared too: «український» with «Україна»
  const shared = (stem: string): boolean => elsewhere.some((other) => other.startsWith(stem) || stem.startsWith(other))
  const own = wordsOf(query).filter((word) => word.length >= MIN_QUERY_WORD && !shared(stemOf(word)))
  const terms = new Map<string, string>()
  for (const term of [...placement.words, ...own]) {
    const key = term.toLowerCase()
    if (!terms.has(key)) {
      terms.set(key, term)
    }
  }
  return [...terms.values()]
}

/** Whether `text` has a term: each word of the term, in its order, starts a word of the text in a row; the case and the inflection do not matter. */
export function hasTerm(text: string, terms: readonly string[]): boolean {
  const words = wordsOf(text)
  return terms.some((term) => {
    const stems = wordsOf(term).map(stemOf)
    return (
      stems.length > 0 &&
      words.some((_, start) => stems.every((stem, offset) => words[start + offset]?.startsWith(stem) === true))
    )
  })
}
