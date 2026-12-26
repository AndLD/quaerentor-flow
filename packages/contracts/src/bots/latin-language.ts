import { BOT_LANGUAGE } from './configuration-terms.js'

// Which of English, French, German and Polish a text in Latin letters is in (task 26.6). They share their letters, so a letter alone tells nothing;
// the common words of each and the letters that mark it do, where there are enough of them. What is not enough says nothing, and a caller never
// takes that for a verdict. Written down with its limits in the log of task 26.6.

/** The languages told here. */
export type LatinLanguage =
  typeof BOT_LANGUAGE.English | typeof BOT_LANGUAGE.French | typeof BOT_LANGUAGE.German | typeof BOT_LANGUAGE.Polish

const words = (list: string): ReadonlySet<string> => new Set(list.split(/\s+/).filter((word) => word !== ''))

/**
 * Common words that only one of the four has. A word that two of them share (`des`, `die`, `to`, `do`, `i`, `was`, `will`, `but`, `son`, `du`, `nie`, `ich`) is on
 * no list, so a word on one list is evidence for that language alone; a test holds it.
 */
export const COMMON_WORDS: Readonly<Record<LatinLanguage, ReadonlySet<string>>> = {
  [BOT_LANGUAGE.English]:
    words(`the and of is are were with that this from has have after over new says said for at not who what more about
    into their its they you your be been can could would should how`),
  [BOT_LANGUAGE.French]:
    words(`le la les un une et est sont dans pour sur avec qui que au aux pas par ce cette ces ses leur leurs ont été être ou
    où mais comme après avant entre sous très aussi selon depuis contre lors`),
  [BOT_LANGUAGE.German]:
    words(`der das und ist sind mit von für auf nicht ein eine einen dem zum zur bei nach über auch wird werden wurde 
    haben sich als oder aber wie noch nur aus zu gegen unter vor dass jetzt neue neuen neues neuer`),
  [BOT_LANGUAGE.Polish]:
    words(`na się jest że jak czy oraz przez dla są był była było będzie może tylko już też także który która które tego jego
    jej przed nad bez między według tym`)
}

/** The letters that mark a language among the four; English has none. */
export const MARKER_LETTERS: Readonly<Record<Exclude<LatinLanguage, typeof BOT_LANGUAGE.English>, RegExp>> = {
  [BOT_LANGUAGE.French]: /[àâæçèéêëîïôœùûÿ]/u,
  [BOT_LANGUAGE.German]: /[äöüß]/u,
  [BOT_LANGUAGE.Polish]: /[ąćęłńśźż]/u
}

/** The article or the pronoun that French joins to the next word with an apostrophe: `l'été`, `qu'il`. */
const FRENCH_ELISION = /^(?:l|d|qu|n|j|c|m)['’]\p{L}/u
/** What says nothing of a language: a placeholder, a link, a channel's name, a hashtag and a domain. */
const SILENT = /\{[^{}]*\}|\bhttps?:\/\/\S+|\bwww\.\S+|[@#][\p{L}\p{N}_]+|\b[\p{L}\p{N}-]+(\.\p{L}{2,})+\b/gu
const WORD = /\p{L}+(?:['’]\p{L}+)*/gu
const LATIN = /\p{Script=Latin}/u
/** A word that starts with a capital letter and is not the first of the text is a name (La Liga, Mbappé, The Last of Us): it gives no evidence. */
const CAPITAL = /^\p{Lu}/u
/** English words that join the words of a title (`The Last of Us`, `Lord of the Rings`): between two names they are part of a name, and say nothing of the sentence. */
const NAME_CONNECTORS: ReadonlySet<string> = new Set(['of', 'the', 'and', 'for'])

/** The fewest words that must give evidence for a language, and the factor by which its evidence must outweigh the next one's. */
const MIN_EVIDENT_WORDS = 2
const LEAD_FACTOR = 2

/** The evidence of one word for each language: a common word counts one, a marking letter one. */
function evidenceOf(word: string): Partial<Record<LatinLanguage, number>> {
  const lower = word.toLowerCase()
  const evidence: Partial<Record<LatinLanguage, number>> = {}
  for (const language of Object.keys(COMMON_WORDS) as LatinLanguage[]) {
    if (COMMON_WORDS[language].has(lower)) evidence[language] = (evidence[language] ?? 0) + 1
  }
  for (const [language, letters] of Object.entries(MARKER_LETTERS) as [keyof typeof MARKER_LETTERS, RegExp][]) {
    if (letters.test(lower)) evidence[language] = (evidence[language] ?? 0) + 1
  }
  if (FRENCH_ELISION.test(lower)) evidence[BOT_LANGUAGE.French] = (evidence[BOT_LANGUAGE.French] ?? 0) + 1
  return evidence
}

/**
 * The places of the words that join two names in a title (`of` in `The Last of Us: Staffel 3`): a connector that has a capitalised word on each side, over
 * any other connectors between them. A title that quotes another language in a title of its own is not told by what it quotes.
 */
function namesAmong(found: readonly string[]): ReadonlySet<number> {
  const inside = new Set<number>()
  const isConnector = (index: number): boolean => NAME_CONNECTORS.has((found[index] ?? '').toLowerCase())
  for (let index = 1; index < found.length - 1; index++) {
    if (!isConnector(index) || CAPITAL.test(found[index] ?? '')) continue
    let left = index - 1
    while (left > 0 && isConnector(left) && !CAPITAL.test(found[left] ?? '')) left--
    let right = index + 1
    while (right < found.length - 1 && isConnector(right) && !CAPITAL.test(found[right] ?? '')) right++
    if (CAPITAL.test(found[left] ?? '') && CAPITAL.test(found[right] ?? '')) inside.add(index)
  }
  return inside
}

/**
 * The language of a text in Latin letters when its words say it: the language with the most evidence, if at least two words give it and it is at
 * least twice the next one's. Undefined where they do not (a short title, a name, a language none of the four).
 */
export function latinLanguageOf(text: string): LatinLanguage | undefined {
  const found: string[] = text.replace(SILENT, ' ').match(WORD) ?? []
  const score = new Map<LatinLanguage, { total: number; words: number }>()
  const insideName = namesAmong(found)
  for (const [index, word] of found.entries()) {
    if (!LATIN.test(word) || (index > 0 && CAPITAL.test(word)) || insideName.has(index)) continue
    for (const [language, count] of Object.entries(evidenceOf(word)) as [LatinLanguage, number][]) {
      const before = score.get(language) ?? { total: 0, words: 0 }
      score.set(language, { total: before.total + count, words: before.words + 1 })
    }
  }
  const ranked = [...score].sort((first, second) => second[1].total - first[1].total)
  const [leader, next] = [ranked[0], ranked[1]]
  if (leader === undefined || leader[1].words < MIN_EVIDENT_WORDS) return undefined
  return next === undefined || leader[1].total >= next[1].total * LEAD_FACTOR ? leader[0] : undefined
}

/** Whether `text` holds a letter that marks French, German or Polish. */
export const hasMarkerLetter = (text: string): boolean =>
  Object.values(MARKER_LETTERS).some((letters) => letters.test(text.toLowerCase()))
