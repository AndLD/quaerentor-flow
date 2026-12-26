import {
  BOT_LANGUAGE,
  type BotLanguage,
  latinLanguageOf,
  RUSSIAN_ONLY_LETTERS_PATTERN,
  UKRAINIAN_ONLY_LETTERS_PATTERN
} from '@quaerentor/contracts'

// Which of the feeds of a site is in the language of the bot it is for (0.1.0's issue I-20), by the letters of its titles.

const CYRILLIC = /\p{Script=Cyrillic}/u
const LATIN = /\p{Script=Latin}/u

/** Whether a title is in the language (true), in another (false), or cannot be told (undefined). */
function isTitleIn(title: string, language: BotLanguage): boolean | undefined {
  if (language === BOT_LANGUAGE.Ukrainian) {
    if (RUSSIAN_ONLY_LETTERS_PATTERN.test(title)) return false
    return UKRAINIAN_ONLY_LETTERS_PATTERN.test(title) ? true : undefined
  }
  if (language === BOT_LANGUAGE.Russian) {
    if (UKRAINIAN_ONLY_LETTERS_PATTERN.test(title)) return false
    return RUSSIAN_ONLY_LETTERS_PATTERN.test(title) ? true : undefined
  }
  if (CYRILLIC.test(title)) return false
  if (language === BOT_LANGUAGE.English) return LATIN.test(title) ? true : undefined
  // French, German and Polish share their Latin letters with English: their words tell, and a title with too few says nothing (task 26.6)
  const looks = latinLanguageOf(title)
  return looks === undefined ? undefined : looks === language
}

/** Whether titles are written in the language, by their letters: more of them are than are not. */
export function areTitlesIn(titles: readonly string[], language: BotLanguage): boolean {
  const told = titles.map((title) => isTitleIn(title, language))
  return told.filter((is) => is === true).length > told.filter((is) => is === false).length
}
