import { normalizeLink } from '@quaerentor/kernel'
import type { HighlightKind, TextSegment } from './post-writing.js'
import { type Weekday, weekdayOf } from './weekday.js'

/** The types of the value of a fixed item's field (task 8.6): each has its own checks and its own format. */
export const FieldType = {
  Number: 'number',
  Text: 'text',
  Date: 'date'
} as const
export type FieldType = (typeof FieldType)[keyof typeof FieldType]

/** What every field of a fixed item has: its name, written `{name}` in the item's text, and how the post highlights its value. */
interface FieldBase {
  readonly name: string
  /** The neutral style of the post's blocks (task 6.11) that each network's renderer shows its own way; none shows the value plain. */
  readonly highlight?: HighlightKind
}

/** A number, within `min` and `max` when they are set, shown with `decimals` digits after the point (as it comes when unset) and a comma for the point when `decimalComma` is set. */
export interface NumberField extends FieldBase {
  readonly type: typeof FieldType.Number
  readonly min?: number
  readonly max?: number
  readonly decimals?: number
  readonly decimalComma: boolean
}

/** A text of at most `maxLength` characters when it is set. */
export interface TextField extends FieldBase {
  readonly type: typeof FieldType.Text
  readonly maxLength?: number
}

/** A date (`yyyy-MM-dd`, with a time or not, or `dd.MM.yyyy`), shown by `format` (the tokens `yyyy`, `yy`, `MM` and `dd`). */
export interface DateField extends FieldBase {
  readonly type: typeof FieldType.Date
  readonly format: string
}

/** A field of a fixed item, with its checks and its format. */
export type FieldSettings = NumberField | TextField | DateField

/** The methods of an API's request. */
export const ApiMethod = {
  Get: 'GET',
  Post: 'POST'
} as const
export type ApiMethod = (typeof ApiMethod)[keyof typeof ApiMethod]

/** One request of an API: its address and its query parameters may hold the variables (`{date:yyyyMMdd}`), and so may the body of a POST. */
export interface ApiRequestSettings {
  readonly id: string
  readonly method: ApiMethod
  readonly url: string
  readonly query: Readonly<Record<string, string>>
  readonly body?: Readonly<Record<string, string>>
  /** The headers sent as they are. */
  readonly headers: Readonly<Record<string, string>>
  /** The headers whose values are the user's keys, kept encrypted beside the bot (11.10). */
  readonly secretHeaders: readonly string[]
}

/**
 * A field taken from an API's answer: the request whose answer holds it, and where: its JSON path in a JSON answer, such as `$[0].rate`, or
 * the selector of a page whose first match's text it is (11.10); one of the two is set.
 */
export type ApiFieldSettings = FieldSettings & {
  readonly request: string
  readonly path?: string
  readonly selector?: string
}

/** How a fixed item is filled. */
export const FixedItemKind = {
  /** By a third-party API that the owner describes (task 8.6). */
  Api: 'api',
  /** By the language model, from the best result of the item's own search (task 8.7). */
  Search: 'search'
} as const
export type FixedItemKind = (typeof FixedItemKind)[keyof typeof FixedItemKind]

/**
 * A fixed item of a topic (task 8.6): a placeholder that only its own kind of data fills, never an item. It sits at `position` in its
 * topic's quote (1 is first), shows `text` with its fields (`{name}`) by the item line of the template, with `emoji` when set, and is
 * linked to `link` under `label`. `subject` names what it shows, so that the selection drops an item that tells the same.
 */
export interface ApiFixedItemSettings {
  readonly kind: typeof FixedItemKind.Api
  /** The days it is filled on, of the post's date in the bot's time zone (task 8.9); every day when unset. */
  readonly weekdays?: readonly Weekday[]
  readonly id: string
  readonly topicId: string
  readonly position: number
  readonly emoji?: string
  readonly text: string
  readonly subject: readonly string[]
  /** The link of the item's source; it may hold the variables. */
  readonly link: string
  readonly label: string
  /** Each sent once per run, within the guards' time (11.10): 0.1.0's own timeout and retries of an item are not read. */
  readonly requests: readonly ApiRequestSettings[]
  readonly fields: readonly ApiFieldSettings[]
}

/** A field the model reads from a search result: what it is, for the model. */
export type SearchFieldSettings = FieldSettings & { readonly description: string }

/**
 * A fixed item filled from a search (task 8.7), for data that no API gives: its own short `query` to the sources of the run (`sources`, or
 * every enabled one when empty), over the last `lookBackHours`; the model names the result that gives what `description` asks for and reads
 * the fields from it. The item links to that result's article under its outlet's name.
 */
export interface SearchFixedItemSettings {
  readonly kind: typeof FixedItemKind.Search
  /** The days it is filled on, of the post's date in the bot's time zone (task 8.9); every day when unset. */
  readonly weekdays?: readonly Weekday[]
  readonly id: string
  readonly topicId: string
  readonly position: number
  readonly emoji?: string
  readonly text: string
  /** What the item shows; its words are also the terms of a source that cannot search (the outlets' feeds). */
  readonly subject: readonly string[]
  readonly query: string
  readonly description: string
  readonly sources: readonly string[]
  readonly lookBackHours: number
  readonly fields: readonly SearchFieldSettings[]
}

export type FixedItemSettings = ApiFixedItemSettings | SearchFixedItemSettings

/** Whether a fixed item is filled for a post of the moment `at`: on every day when it names none, else on the days it names, by the date in the bot's time zone. */
export function isFilledOn(item: FixedItemSettings, at: Date, timeZone: string): boolean {
  return item.weekdays === undefined || item.weekdays.includes(weekdayOf(at, timeZone))
}

/** A fixed item filled for a run: its text cut into the pieces its highlighted values mark, its link and its label, and its subject. */
export interface FilledFixedItem {
  readonly id: string
  readonly topicId: string
  readonly position: number
  readonly subject: readonly string[]
  readonly emoji?: string
  readonly text: readonly TextSegment[]
  readonly link: string
  readonly label: string
}

/** A fixed item left out of a run, and why: the post goes out without it. */
export interface FixedItemFailure {
  readonly itemId: string
  readonly reason: string
}

/** What a run made of its fixed items. */
export interface FixedItemsOfRun {
  readonly filled: readonly FilledFixedItem[]
  readonly failed: readonly FixedItemFailure[]
}

/** A run with no fixed item. */
export const NO_FIXED_ITEMS: FixedItemsOfRun = { filled: [], failed: [] }

/** Whether a link is of an article that a fixed item of the post links: such an article is not listed again as news (I-111). */
export function linkedByFixedItem(items: readonly FilledFixedItem[]): (link: string) => boolean {
  const linked = new Set(items.map((item) => normalizeLink(item.link)))
  return (link) => linked.has(normalizeLink(link))
}
