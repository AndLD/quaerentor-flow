// The typed constants of a bot's configuration, as the owner-edited files of 0.1.0 named them (packages/bot/src/domain), shared by the API's
// validation, the web's forms and the runner's stages.

/**
 * Every language the code knows: those of a bot's post and of the website, one list (record 0007). A new language is added here and in the tables
 * that the typecheck then names. Which of them people are offered is `offeredLanguages` (`languages.ts`), not this list.
 */
export const BOT_LANGUAGE = {
  Ukrainian: 'uk',
  English: 'en',
  Russian: 'ru',
  French: 'fr',
  German: 'de',
  Polish: 'pl'
} as const
export type BotLanguage = (typeof BOT_LANGUAGE)[keyof typeof BOT_LANGUAGE]

/**
 * Where a destination publishes to: a Telegram channel or group by a bot of its own, or the digest, the user's private chat with the
 * service's Telegram bot (task 21.13). Other social networks later.
 */
export const NETWORK = { Telegram: 'telegram', Digest: 'telegram-digest' } as const
export type Network = (typeof NETWORK)[keyof typeof NETWORK]

/**
 * What a destination gets (task 21.14): the posts of the scheduled runs and of "run now" when it is live, a post only by the user's press when
 * it is a test, and nothing when it is off, with its token, its template and its posts kept.
 */
export const DESTINATION_MODE = { Live: 'live', Test: 'test', Off: 'off' } as const
export type DestinationMode = (typeof DESTINATION_MODE)[keyof typeof DESTINATION_MODE]

/** The channel that a digest names: its chat is the user's joined chat at the time of a send, and no address of theirs. */
export const DIGEST_CHANNEL = 'private-chat'

/** The kinds of the sources of the search (task 8.1 of 0.1.0). */
export const SOURCE_KIND = {
  Tavily: 'tavily',
  GoogleNewsRss: 'google-news-rss',
  /** Bing News' RSS feed (28.6): a search with no key beside Google News, which a user switches on. */
  BingNewsRss: 'bing-news-rss',
  Rss: 'rss'
} as const
export type SourceKind = (typeof SOURCE_KIND)[keyof typeof SOURCE_KIND]

/** The formatting of a line of a post. */
export const TEXT_STYLE = {
  Plain: 'plain',
  Bold: 'bold',
  Italic: 'italic',
  Underline: 'underline',
  /** Hidden until the reader taps it (Telegram's spoiler). */
  Spoiler: 'spoiler'
} as const
export type TextStyle = (typeof TEXT_STYLE)[keyof typeof TEXT_STYLE]

/** The kinds of media a post may carry, sent before its text. */
export const MEDIA_KIND = { Photo: 'photo', Video: 'video' } as const
export type MediaKind = (typeof MEDIA_KIND)[keyof typeof MEDIA_KIND]

/** The kinds of a fixed item: filled by a request to an outside API, or from a search. */
export const FIXED_ITEM_KIND = { Api: 'api', Search: 'search' } as const
export type FixedItemKind = (typeof FIXED_ITEM_KIND)[keyof typeof FIXED_ITEM_KIND]

/** The types of a fixed item's field. */
export const FIELD_TYPE = { Number: 'number', Text: 'text', Date: 'date' } as const
export type FieldType = (typeof FIELD_TYPE)[keyof typeof FIELD_TYPE]

/** The methods of a fixed item's request. */
export const API_METHOD = { Get: 'GET', Post: 'POST' } as const
export type ApiMethod = (typeof API_METHOD)[keyof typeof API_METHOD]

/** How a field's value is highlighted in the post. */
export const HIGHLIGHT_KIND = { Number: 'number', Date: 'date' } as const
export type HighlightKind = (typeof HIGHLIGHT_KIND)[keyof typeof HIGHLIGHT_KIND]

/** The days of the week a fixed item is filled on. */
export const WEEKDAY = {
  Monday: 'mon',
  Tuesday: 'tue',
  Wednesday: 'wed',
  Thursday: 'thu',
  Friday: 'fri',
  Saturday: 'sat',
  Sunday: 'sun'
} as const
export type Weekday = (typeof WEEKDAY)[keyof typeof WEEKDAY]

/** The placeholders a line of the template may hold, written `{name}`. */
export const TEMPLATE_PLACEHOLDER = {
  Date: 'date',
  Weekday: 'weekday',
  FromTime: 'fromTime',
  FromDate: 'fromDate',
  Since: 'since',
  Until: 'until',
  Generated: 'generated',
  Time: 'time',
  PartOfDay: 'partOfDay',
  Name: 'name',
  Icon: 'icon',
  Note: 'note',
  Emoji: 'emoji',
  Title: 'title',
  Source: 'source',
  Summary: 'summary'
} as const
export type TemplatePlaceholder = (typeof TEMPLATE_PLACEHOLDER)[keyof typeof TEMPLATE_PLACEHOLDER]

/** The longest query the search takes, in characters (Tavily's limit). */
export const MAX_SEARCH_QUERY_LENGTH = 400

/** The most queries of one topic (the product's bots, The configuration). */
export const MAX_QUERIES_OF_A_TOPIC = 5

/** The least time between two scheduled runs of a bot, in minutes (the product's bots, The runs). */
export const MIN_MINUTES_BETWEEN_RUNS = 120

/** The times of day of the one run a day that a new bot starts with, unless an admin set others (task 13.14). */
export const DEFAULT_SCHEDULE_TIMES: readonly string[] = ['09:00']

/** The longest look-back limit of a run's time window, in hours, and the most items a post may list. */
export const MAX_LOOK_BACK_HOURS = 168
export const MAX_ITEM_LIMIT = 300

/** The placeholders that a text holds, in order, known or not. */
export function placeholdersOf(text: string): string[] {
  // Split by a pattern with one group, the text alternates with the group's matches: the odd elements are the placeholders
  return text.split(/\{([^{}]*)\}/).filter((_part, index) => index % 2 === 1)
}
