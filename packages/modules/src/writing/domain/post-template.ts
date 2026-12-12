import type { MediaKind } from './media-kind.js'
import { TemplatePlaceholder } from './template-placeholder.js'
import type { TextStyle } from './text-style.js'

/** One line of the template: its text with placeholders, its formatting, and whether it is written in capital letters. */
export interface TemplateLine {
  readonly text: string
  readonly style: TextStyle
  readonly upperCase?: boolean
}

/** The line of a news item: which of its placeholders, if any, links to the item, and the emoji it shows when the model writes none. */
export interface ItemLine extends TemplateLine {
  readonly linked?: typeof TemplatePlaceholder.Title | typeof TemplatePlaceholder.Source
  readonly emoji?: string
}

/**
 * A line of the footer. With a `prompt` (task 6.14) its text holds `{generated}`, which shows what the language model wrote by the prompt for
 * the post, of at most `maxLength` characters, or the `fallback` when there is no usable text.
 */
export interface FooterLine extends TemplateLine {
  readonly prompt?: string
  readonly fallback?: string
  readonly maxLength?: number
}

/** What the generated line of a template asks of the language model. */
export interface GeneratedLine {
  readonly prompt: string
  readonly maxLength: number
}

/** The most characters of a generated text when its line sets no `maxLength`. */
export const DEFAULT_GENERATED_LENGTH = 150

/** The media sent before the text of every post. */
export interface PostMedia {
  readonly kind: MediaKind
  readonly url: string
}

/**
 * The template the owner edits: the header and the line under it, the label of the summary the language model writes (no summary without it),
 * how a topic heading shows a topic and its note, the parts of a topic, the news items (in a collapsed quote per topic), the lines of the
 * footer, and the media.
 */
export interface PostTemplate {
  readonly header: TemplateLine
  readonly subheader?: TemplateLine
  readonly summary?: TemplateLine
  readonly topic: TemplateLine
  readonly topicNote?: TemplateLine
  readonly topicPart: TemplateLine
  readonly item: ItemLine
  readonly footer?: readonly FooterLine[]
  readonly media?: PostMedia
}

/** What the header, the line under it and the footer may show: the day of the post and the span of its news. */
const POST_MOMENTS = [
  TemplatePlaceholder.Date,
  TemplatePlaceholder.Weekday,
  TemplatePlaceholder.FromTime,
  TemplatePlaceholder.FromDate,
  TemplatePlaceholder.Since,
  TemplatePlaceholder.Until
] as const

/** The placeholders each line of the template allows. */
export const ALLOWED_PLACEHOLDERS: Readonly<Record<keyof Omit<PostTemplate, 'media'>, readonly TemplatePlaceholder[]>> =
  {
    header: POST_MOMENTS,
    subheader: POST_MOMENTS,
    summary: [],
    topic: [TemplatePlaceholder.Icon, TemplatePlaceholder.Name],
    topicNote: [TemplatePlaceholder.Note],
    topicPart: [TemplatePlaceholder.Name],
    item: [
      TemplatePlaceholder.Emoji,
      TemplatePlaceholder.Title,
      TemplatePlaceholder.Source,
      TemplatePlaceholder.Summary,
      TemplatePlaceholder.Time
    ],
    footer: [...POST_MOMENTS, TemplatePlaceholder.Generated]
  }

/** The one line of the footer that the language model writes, if the template has it. */
export function generatedLineOf(template: PostTemplate): GeneratedLine | undefined {
  for (const { prompt, maxLength } of template.footer ?? []) {
    if (prompt !== undefined) {
      return { prompt, maxLength: maxLength ?? DEFAULT_GENERATED_LENGTH }
    }
  }
  return undefined
}
