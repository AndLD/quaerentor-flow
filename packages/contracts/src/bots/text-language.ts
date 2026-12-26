import { BOT_LANGUAGE, type BotLanguage } from './configuration-terms.js'
import { latinLanguageOf } from './latin-language.js'

// Which language a text of a post looks to be in, by its letters alone (I-93, I-92), as the feeds are told (0.1.0's issue I-20). It is a caution,
// never a rule: what says nothing for sure gets none.

/** The letters of Russian that Ukrainian does not use, and those of Ukrainian that Russian does not. */
export const RUSSIAN_ONLY_LETTERS_PATTERN = /[ёыэъ]/i
export const UKRAINIAN_ONLY_LETTERS_PATTERN = /[іїєґ]/i

/** The languages whose Latin letters English shares, which no letter tells from it: their words do (task 26.6, `latin-language.ts`). */
const LATIN_LANGUAGES_BY_WORDS: readonly BotLanguage[] = [BOT_LANGUAGE.French, BOT_LANGUAGE.German, BOT_LANGUAGE.Polish]

/** The language a text looks to be in: `cyrillic` is Ukrainian or Russian, which its letters do not tell apart. */
export const TEXT_LOOKS = {
  Ukrainian: 'uk',
  Russian: 'ru',
  English: 'en',
  French: 'fr',
  German: 'de',
  Polish: 'pl',
  Cyrillic: 'cyrillic'
} as const
export type TextLooks = (typeof TEXT_LOOKS)[keyof typeof TEXT_LOOKS]

/** What says nothing of a language: a placeholder, a link, a channel's name, a hashtag and a domain. */
const SILENT = /\{[^{}]*\}|\bhttps?:\/\/\S+|\bwww\.\S+|[@#][\p{L}\p{N}_]+|\b[\p{L}\p{N}-]+(\.\p{L}{2,})+\b/gu
const WORD = /\p{L}+(?:['’]\p{L}+)*/gu
const CYRILLIC = /\p{Script=Cyrillic}/u
const LATIN = /\p{Script=Latin}/u
/** The fewest letters of a Cyrillic word that say anything of a text in a bot that writes in English. */
const SURE_WORD = 3
/** A word all in lower case from its start, which a name is not. */
const PLAIN_WORD = /^\p{Ll}{2,}/u

function cyrillicLooks(words: readonly string[]): TextLooks | undefined {
  const all = words.join(' ')
  if (RUSSIAN_ONLY_LETTERS_PATTERN.test(all)) return TEXT_LOOKS.Russian
  return UKRAINIAN_ONLY_LETTERS_PATTERN.test(all) ? TEXT_LOOKS.Ukrainian : undefined
}

/** The language `text` looks to be in when it is another than the bot's; undefined when it is the bot's, or nothing tells. */
export function foreignLanguageOf(text: string, language: BotLanguage): TextLooks | undefined {
  const words: string[] = text.replace(SILENT, ' ').match(WORD) ?? []
  const cyrillic = words.filter((word) => CYRILLIC.test(word))
  const latin = words.filter((word) => !CYRILLIC.test(word) && LATIN.test(word))
  if (cyrillic.length > 0) {
    const told = cyrillicLooks(cyrillic)
    // Ukrainian and Russian are told from each other by the letters only one has (I-92); the other's letters are the sign
    if (language === BOT_LANGUAGE.Ukrainian) return told === TEXT_LOOKS.Russian ? told : undefined
    if (language === BOT_LANGUAGE.Russian) return told === TEXT_LOOKS.Ukrainian ? told : undefined
    const sure = cyrillic.some((word) => word.length >= SURE_WORD) && cyrillic.length >= latin.length
    return sure ? (told ?? TEXT_LOOKS.Cyrillic) : undefined
  }
  if (LATIN_LANGUAGES_BY_WORDS.includes(language)) {
    // A text with too few words or letters of any says nothing; one that another has more of is in another
    const looks = latinLanguageOf(text)
    return looks === undefined || looks === language ? undefined : looks
  }
  if (language === BOT_LANGUAGE.English) return undefined
  // A Latin name is at home in a Ukrainian or a Russian post: two words of which one is no name are a sentence of another language
  const sentence = latin.length >= 2 && latin.some((word) => PLAIN_WORD.test(word))
  return sentence ? TEXT_LOOKS.English : undefined
}
