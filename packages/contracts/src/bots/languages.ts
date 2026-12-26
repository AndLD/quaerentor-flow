import { z } from 'zod'
import { BOT_LANGUAGE, type BotLanguage } from './configuration-terms.js'

// Which of the languages the code knows are offered to people (task 26.1). The website and the bots share one list, so that a language the website
// offers is never one a bot refuses.

/**
 * The languages whose texts are not all there yet: tried in the development and in the tests, offered to nobody on production, neither on the
 * website nor for a bot. It is empty since task 26.7 offered French, German and Polish: every table by language holds all six. A language added
 * later goes into `BOT_LANGUAGE` and here, written part by part, and leaves this list when its texts are all there.
 */
export const PREVIEW_LANGUAGES = [] as const satisfies readonly BotLanguage[]

export type PreviewLanguage = (typeof PREVIEW_LANGUAGES)[number]
/** The languages whose texts are all there: every table by language holds them. */
export type WrittenLanguage = Exclude<BotLanguage, PreviewLanguage>

const isPreview = (language: BotLanguage): boolean => PREVIEW_LANGUAGES.some((known) => known === language)

/** The languages whose texts are all there, in the order of the switch of the language: the first is the default. */
export const WRITTEN_LANGUAGES: readonly WrittenLanguage[] = Object.values(BOT_LANGUAGE).filter(
  (language): language is WrittenLanguage => !isPreview(language)
)

/** The languages everyone is offered: the written ones. */
export const OFFERED_LANGUAGES: readonly BotLanguage[] = WRITTEN_LANGUAGES

/**
 * Whether the languages in preview are offered. Each process reads it from its environment when it starts: `PREVIEW_LANGUAGES=true` for the API and the
 * runner, `NEXT_PUBLIC_PREVIEW_LANGUAGES=true` for the web (its server and its code in the browser, which Next.js puts the value in at the build, where
 * the name is written out in full; the web's `PREVIEW_LANGUAGES` alone would offer six languages to the server and three to the browser). Nothing sets either on production, so a process that forgot to is safe.
 */
function previewIsSetInEnvironment(): boolean {
  // Each is read where it is written out in full, which is where Next.js puts a value in; a browser with no `process` has neither
  const fromServer = ((): boolean => {
    try {
      return process.env.PREVIEW_LANGUAGES === 'true'
    } catch {
      return false
    }
  })()
  const fromBuild = ((): boolean => {
    try {
      return process.env.NEXT_PUBLIC_PREVIEW_LANGUAGES === 'true'
    } catch {
      return false
    }
  })()
  return fromServer || fromBuild
}

let previewIsOn = previewIsSetInEnvironment()

let hiddenLanguages: readonly BotLanguage[] = PREVIEW_LANGUAGES

/**
 * Sets it by hand, for the tests: whether the languages in preview are offered, and which languages are in preview (the list above, empty, unless a test
 * names some to try the hiding that a language added later will need). A test puts it back after with `setPreviewLanguages(false)`.
 */
export function setPreviewLanguages(on: boolean, inPreview: readonly BotLanguage[] = PREVIEW_LANGUAGES): void {
  previewIsOn = on
  hiddenLanguages = inPreview
}

/** The languages that people are offered now, in order. */
export function offeredLanguages(): readonly BotLanguage[] {
  const all = Object.values(BOT_LANGUAGE)
  return previewIsOn ? all : all.filter((language) => !hiddenLanguages.includes(language))
}

export const isOfferedLanguage = (language: string): language is BotLanguage =>
  offeredLanguages().some((known) => known === language)

/** A language that a request may name: one of the known, and offered. The schemas of a stored configuration and of an answer read every language the code knows. */
export const offeredLanguageSchema = z
  .enum(BOT_LANGUAGE)
  .refine(isOfferedLanguage, { error: 'This language is not offered' })

/**
 * A table by language: the texts of the written languages are all there, and those of a language in preview only as far as its task has got
 * (26.2 to 26.4), the rest being English. While `PREVIEW_LANGUAGES` is empty, as since task 26.7, every table by language must hold all six or the typecheck fails.
 */
export type ByLanguage<T> = Readonly<Record<WrittenLanguage, T> & Partial<Record<PreviewLanguage, T>>>

/** What a table holds for a language, or for English where the language's own is not written yet. */
export const ofLanguage = <T>(table: ByLanguage<T>, language: BotLanguage): T =>
  (table as Readonly<Partial<Record<BotLanguage, T>>>)[language] ?? table[BOT_LANGUAGE.English]

/**
 * The order in which a text that an admin wrote is looked for when the language asked for has none (task 26.1; task 26.5 applies it to every
 * editor): the language's own, then these. Ukrainian and English are always written, so they end every chain; Russian, which had only Ukrainian
 * to fall back on, keeps it first, and the new languages show English, which a person who reads them is likelier to read than Ukrainian.
 */
const TEXT_FALLBACK: Readonly<Record<BotLanguage, readonly BotLanguage[]>> = {
  [BOT_LANGUAGE.Ukrainian]: [BOT_LANGUAGE.English],
  [BOT_LANGUAGE.English]: [BOT_LANGUAGE.Ukrainian],
  [BOT_LANGUAGE.Russian]: [BOT_LANGUAGE.Ukrainian, BOT_LANGUAGE.English],
  [BOT_LANGUAGE.French]: [BOT_LANGUAGE.English, BOT_LANGUAGE.Ukrainian],
  [BOT_LANGUAGE.German]: [BOT_LANGUAGE.English, BOT_LANGUAGE.Ukrainian],
  [BOT_LANGUAGE.Polish]: [BOT_LANGUAGE.English, BOT_LANGUAGE.Ukrainian]
}

/** The text in the language, else in the first language of its fallback order that has one that is not blank; nothing when none has. */
export function textInLanguage<T>(
  texts: Readonly<Partial<Record<BotLanguage, T | undefined>>>,
  language: BotLanguage
): T | undefined {
  for (const known of [language, ...TEXT_FALLBACK[language]]) {
    const text = texts[known]
    if (text !== undefined && text !== '') return text
  }
  return undefined
}
