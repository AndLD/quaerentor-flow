/** The placeholders a line of the template may hold, written `{name}`; each line allows its own (`PostTemplate`). */
export const TemplatePlaceholder = {
  /** The date of the post, in the bot's time zone. */
  Date: 'date',
  /** The weekday of the post in the bot's time zone, with a capital letter. */
  Weekday: 'weekday',
  /** The time and the date where the window of the post's search run starts, in the bot's time zone (task 6.13). */
  FromTime: 'fromTime',
  FromDate: 'fromDate',
  /** The two ends of that window in the bot's time zone: each its time, and its date unless both ends fall on the day of the post (I-32). */
  Since: 'since',
  Until: 'until',
  /** The text the language model writes for a line of the footer that has a prompt (task 6.14). */
  Generated: 'generated',
  /** The time of publication of a news item, in the bot's time zone (task 6.13); in a prompt, the time of the post (I-36). */
  Time: 'time',
  /** The part of the day of the post in the bot's time zone, in a prompt (I-36): `ранок`, `день`, `вечір` or `ніч`. */
  PartOfDay: 'partOfDay',
  /** The name of a topic or of a part. */
  Name: 'name',
  /** The icon of a topic. */
  Icon: 'icon',
  /** The note of a topic. */
  Note: 'note',
  /** The emoji of a news item. */
  Emoji: 'emoji',
  Title: 'title',
  Source: 'source',
  Summary: 'summary'
} as const

export type TemplatePlaceholder = (typeof TemplatePlaceholder)[keyof typeof TemplatePlaceholder]

/** The placeholders that a text holds, in order, known or not. */
export function placeholdersOf(text: string): string[] {
  // Split by a pattern with one group, the text alternates with the group's matches: the odd elements are the placeholders
  return text.split(/\{([^{}]*)\}/).filter((_part, index) => index % 2 === 1)
}
