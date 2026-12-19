import { LANGUAGE_PACKS, type LanguagePack } from './language-pack.js'
import type { PostLanguage } from './render-post.js'

/** The language rules of the post check: the bot's language, and the further rules its user gives. */
export interface LanguageRules {
  readonly pack: LanguagePack
  /** Further rules for the model, each a sentence added to its instruction. */
  readonly notes: readonly string[]
}

/** The rules of the language check of a bot, with the notes of its user where its language takes them. */
export function languageRulesOf(language: PostLanguage, notes: readonly string[]): LanguageRules {
  const pack = LANGUAGE_PACKS[language]
  return { pack, notes: pack.takesBotNotes ? notes : [] }
}

/** The letters of `text` that the language does not use, each once, in lower case, in the order they first appear; empty for none. */
export function forbiddenLettersOf(text: string, rules: LanguageRules): string[] {
  const forbidden = rules.pack.foreignLetter
  return [...new Set(Array.from(text.toLowerCase()).filter((letter) => forbidden.test(letter)))]
}
