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
  },
  // French, German and Polish share their Latin letters with English: the only letter none of them has is Cyrillic, and no Latin letter is
  // forbidden, since names carry them (Müller, Škoda, Zoë). The model's own answer tells the rest (task 26.6, its log); the notes are what the model reads.
  [POST_LANGUAGE.French]: {
    name: 'French',
    foreignLetter: /\p{Script=Cyrillic}/u,
    foreignLetterNames: 'any Cyrillic letter',
    summaryExample: 'Le dollar vaut 45,21 hryvnias ; la demande de versement est ouverte jusqu’au 31 décembre.',
    checkNotes: [
      'Write a name or a brand that is in Cyrillic letters in Latin letters.',
      'A name of a person, a brand or an institution stays as it is written; a title or a phrase in English or another language is put into French.',
      'What a site adds is, for example, "Lire la suite" or "Abonnez-vous".'
    ],
    takesBotNotes: false
  },
  [POST_LANGUAGE.German]: {
    name: 'German',
    foreignLetter: /\p{Script=Cyrillic}/u,
    foreignLetterNames: 'any Cyrillic letter',
    summaryExample: 'Der Dollar steht bei 45,21 Hrywnja; der Antrag auf die Zahlung ist bis zum 31. Dezember möglich.',
    checkNotes: [
      'Write a name or a brand that is in Cyrillic letters in Latin letters.',
      'Write ä, ö, ü and ß as letters, never as ae, oe, ue or ss; nouns have a capital letter.',
      'A name of a person, a brand or an institution stays as it is written; a title or a phrase in English or another language is put into German.',
      'What a site adds is, for example, "Weiterlesen" or "Jetzt abonnieren".'
    ],
    takesBotNotes: false
  },
  [POST_LANGUAGE.Polish]: {
    name: 'Polish',
    foreignLetter: /\p{Script=Cyrillic}/u,
    foreignLetterNames: 'any Cyrillic letter',
    summaryExample: 'Dolar kosztuje 45,21 hrywny; wniosek o wypłatę można złożyć do 31 grudnia.',
    checkNotes: [
      'Write a name or a brand that is in Cyrillic letters in Latin letters.',
      'Write the Polish letters ą, ć, ę, ł, ń, ó, ś, ź and ż, never the plain letters in their place.',
      'A name of a person, a brand or an institution stays as it is written; a title or a phrase in English or another language is put into Polish.',
      'What a site adds is, for example, "Czytaj dalej" or "Zapisz się".'
    ],
    takesBotNotes: false
  }
}
