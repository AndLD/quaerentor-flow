import { POST_LANGUAGE, type PostLanguage } from './render-post.js'

/**
 * What the instructions of the language model and the language check know of one language of a bot: a language is added here (the product's
 * bots, Language).
 */
export interface LanguagePack {
  /** The language's name, as the instructions say it. */
  readonly name: string
  /** A letter the language never uses, as a pattern of one letter: a text that holds one is not written in it. */
  readonly foreignLetter: RegExp
  /** Those letters as the check's instruction names them. */
  readonly foreignLetterNames: string
  /** A summary as the model should write it: concrete, with a number and a date. */
  readonly summaryExample: string
  /** What the check is told beyond the common rules. */
  readonly checkNotes: readonly string[]
  /** Whether the bot's own notes on the language hold for it: the cabinet takes them for Ukrainian and Russian, whose check is alike. */
  readonly takesBotNotes: boolean
}

/** The letters of Russian that Ukrainian does not use. */
export const RUSSIAN_ONLY_LETTERS = ['ё', 'ы', 'э', 'ъ'] as const
/** The letters of Ukrainian that Russian does not use. */
export const UKRAINIAN_ONLY_LETTERS = ['і', 'ї', 'є', 'ґ'] as const

export const LANGUAGE_PACKS: Readonly<Record<PostLanguage, LanguagePack>> = {
  [POST_LANGUAGE.Ukrainian]: {
    name: 'Ukrainian',
    foreignLetter: new RegExp(`[${RUSSIAN_ONLY_LETTERS.join('')}]`, 'u'),
    foreignLetterNames: RUSSIAN_ONLY_LETTERS.join(', '),
    summaryExample: 'Долар — 45,21 грн; подати заяву на виплату треба до 31 грудня.',
    checkNotes: ['What a site adds is, for example, "Читайте на UKR.NET".'],
    takesBotNotes: true
  },
  [POST_LANGUAGE.English]: {
    name: 'English',
    foreignLetter: /\p{Script=Cyrillic}/u,
    foreignLetterNames: 'any Cyrillic letter',
    summaryExample: 'The dollar is at 45.21 hryvnias; applications for the payment close on 31 December.',
    checkNotes: ['Write a name or a brand that is in Cyrillic letters in Latin letters.'],
    takesBotNotes: false
  },
  [POST_LANGUAGE.Russian]: {
    name: 'Russian',
    foreignLetter: new RegExp(`[${UKRAINIAN_ONLY_LETTERS.join('')}]`, 'u'),
    foreignLetterNames: UKRAINIAN_ONLY_LETTERS.join(', '),
    summaryExample: 'Доллар — 45,21 грн; подать заявление на выплату нужно до 31 декабря.',
    checkNotes: ['What a site adds is, for example, "Читайте нас в Telegram".'],
    takesBotNotes: true
  }
}
