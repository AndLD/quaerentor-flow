import {
  dateTextOf,
  POST_LANGUAGE,
  type PostLanguage,
  type PostLocale,
  timeTextOf,
  weekdayNameOf
} from './render-post.js'
import { TemplatePlaceholder } from './template-placeholder.js'

/** The part of the day of a post in the bot's time zone (`{partOfDay}`, I-36); its name in a prompt is in the bot's language (I-48). */
export const PartOfDay = { Morning: 'morning', Day: 'day', Evening: 'evening', Night: 'night' } as const

export type PartOfDay = (typeof PartOfDay)[keyof typeof PartOfDay]

/** The name of each part of the day as a prompt of the template writes it, in each language. */
const PART_OF_DAY_NAMES: Readonly<Record<PostLanguage, Readonly<Record<PartOfDay, string>>>> = {
  [POST_LANGUAGE.Ukrainian]: { morning: 'ранок', day: 'день', evening: 'вечір', night: 'ніч' },
  [POST_LANGUAGE.English]: { morning: 'morning', day: 'day', evening: 'evening', night: 'night' },
  [POST_LANGUAGE.Russian]: { morning: 'утро', day: 'день', evening: 'вечер', night: 'ночь' },
  [POST_LANGUAGE.French]: { morning: 'matin', day: 'journée', evening: 'soir', night: 'nuit' },
  [POST_LANGUAGE.German]: { morning: 'Morgen', day: 'Tag', evening: 'Abend', night: 'Nacht' },
  [POST_LANGUAGE.Polish]: { morning: 'ranek', day: 'dzień', evening: 'wieczór', night: 'noc' }
}

/** The hour, in the bot's time zone, at which each part of the day starts, in order; the night runs to the morning. */
const PARTS_OF_DAY: readonly (readonly [number, PartOfDay])[] = [
  [5, PartOfDay.Morning],
  [12, PartOfDay.Day],
  [17, PartOfDay.Evening],
  [22, PartOfDay.Night]
]

/** The placeholders a prompt of the template may hold: the moment of the post, in the bot's time zone (I-36). */
export const PROMPT_PLACEHOLDERS = [
  TemplatePlaceholder.Date,
  TemplatePlaceholder.Weekday,
  TemplatePlaceholder.Time,
  TemplatePlaceholder.PartOfDay
] as const

/** The part of the day of a moment in a time zone: the morning from 05:00, the day from 12:00, the evening from 17:00, the night from 22:00. */
export function partOfDayOf(at: Date, timeZone: string): PartOfDay {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone }).format(at))
  let part: PartOfDay = PartOfDay.Night
  for (const [start, name] of PARTS_OF_DAY) {
    if (hour >= start) {
      part = name
    }
  }
  return part
}

/**
 * A prompt of the template with its placeholders filled for a post of the moment `at` (I-36): the date, the weekday, the time and the part of the
 * day, in the bot's time zone and language. The template's validation allows no other placeholder in a prompt, so none is left.
 */
export function fillPrompt(prompt: string, at: Date, locale: PostLocale): string {
  const { timeZone, language } = locale
  const values: Record<(typeof PROMPT_PLACEHOLDERS)[number], string> = {
    [TemplatePlaceholder.Date]: dateTextOf(at, locale),
    [TemplatePlaceholder.Weekday]: weekdayNameOf(at, locale),
    [TemplatePlaceholder.Time]: timeTextOf(at, timeZone),
    [TemplatePlaceholder.PartOfDay]: PART_OF_DAY_NAMES[language][partOfDayOf(at, timeZone)]
  }
  return PROMPT_PLACEHOLDERS.reduce((filled, name) => filled.replaceAll(`{${name}}`, values[name]), prompt)
}
