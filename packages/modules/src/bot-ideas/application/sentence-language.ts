import { BOT_LANGUAGE, type BotLanguage, hasMarkerLetter, latinLanguageOf } from '@quaerentor/contracts'
import { OTHER_LANGUAGE } from './idea-rules.js'

/** The language of a sentence that its letters decide: a language of a bot, or the other one where no bot writes in it. */
export type SentenceLanguage = BotLanguage | typeof OTHER_LANGUAGE

// Ukrainian and Russian share most letters, and a model takes one for the other, so the letters that only one has decide (I-144)
const UKRAINIAN_LETTERS = /[іїєґ]/u
const RUSSIAN_LETTERS = /[ыэъёў]/u
const APOSTROPHES = /['’ʼ]/u
const LATIN_BEYOND_ASCII = /(?=\p{Script=Latin})[^\p{ASCII}]/u

// Short words that only one of the two has, for a sentence whose words have none of those letters
const UKRAINIAN_WORDS: ReadonlySet<string> = new Set([
  'та',
  'й',
  'що',
  'це',
  'як',
  'або',
  'від',
  'із',
  'про',
  'зі',
  'чи',
  'для'
])
const RUSSIAN_WORDS: ReadonlySet<string> = new Set([
  'и',
  'о',
  'об',
  'что',
  'это',
  'как',
  'или',
  'от',
  'из',
  'при',
  'про'
])
const SHARED_WORDS: ReadonlySet<string> = new Set([...UKRAINIAN_WORDS].filter((word) => RUSSIAN_WORDS.has(word)))

const LETTERS = { Cyrillic: /\p{Script=Cyrillic}/gu, Latin: /\p{Script=Latin}/gu } as const

const count = (text: string, script: keyof typeof LETTERS): number => (text.match(LETTERS[script]) ?? []).length

function cyrillicLanguage(words: readonly string[]): SentenceLanguage | undefined {
  const own = (letters: RegExp, only: ReadonlySet<string>): number =>
    words.filter((word) => letters.test(word) || (only.has(word) && !SHARED_WORDS.has(word))).length
  const ukrainian = own(UKRAINIAN_LETTERS, UKRAINIAN_WORDS) + words.filter((word) => APOSTROPHES.test(word)).length
  const russian = own(RUSSIAN_LETTERS, RUSSIAN_WORDS)
  if (ukrainian > 0 && russian > 0) return OTHER_LANGUAGE
  if (ukrainian > 0) return BOT_LANGUAGE.Ukrainian
  return russian > 0 ? BOT_LANGUAGE.Russian : undefined
}

/**
 * The language of a sentence where its letters say it: Cyrillic letters that only Ukrainian has make it Ukrainian, those that only Russian
 * has make it Russian (I-92), a mix of both makes it another. A Latin sentence is French, German or Polish where its words and letters say it
 * (task 26.6, `latinLanguageOf`), and another where it holds a letter beyond ASCII that none of the three has (Spanish, Czech). Undefined where
 * they do not say (a Cyrillic sentence of letters both share, English, or a short Latin one), and the model's own reading of the sentence stands.
 */
export function sentenceLanguageOf(sentence: string): SentenceLanguage | undefined {
  const cyrillic = count(sentence, 'Cyrillic')
  const latin = count(sentence, 'Latin')
  if (cyrillic === 0 && latin === 0) return undefined
  if (cyrillic >= latin) {
    const words = sentence.toLowerCase().match(/[\p{L}'’ʼ]+/gu) ?? []
    return cyrillicLanguage(words.filter((word) => /\p{Script=Cyrillic}/u.test(word)))
  }
  const looks = latinLanguageOf(sentence)
  if (looks !== undefined && looks !== BOT_LANGUAGE.English) return looks
  return LATIN_BEYOND_ASCII.test(sentence) && !hasMarkerLetter(sentence) ? OTHER_LANGUAGE : undefined
}
