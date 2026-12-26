import type { BotLanguage } from '../bots/configuration-terms.js'

/**
 * The languages of the website, which an admin may write a text in (record 0007, tasks I-91 and 26.5): every language the code knows, so a text
 * that was stored is read in all of them. What an editor offers is `offeredLanguages()`; the three in preview are offered nowhere on production
 * until task 26.7, so an admin writes nothing in them there, and what is stored in them reaches no reader.
 */
export const SITE_LANGUAGES = ['uk', 'en', 'ru', 'fr', 'de', 'pl'] as const satisfies readonly BotLanguage[]

export type SiteLanguage = (typeof SITE_LANGUAGES)[number]

/** The two languages that an editor asks for, as before the others: a text of the website is never left without them. */
export const ASKED_SITE_LANGUAGES = ['uk', 'en'] as const satisfies readonly SiteLanguage[]

/** Every language of a text that is optional: all but the two that are asked for. */
export const OPTIONAL_SITE_LANGUAGES = SITE_LANGUAGES.filter(
  (language) => !ASKED_SITE_LANGUAGES.some((asked) => asked === language)
)
