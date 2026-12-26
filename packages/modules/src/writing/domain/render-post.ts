import { PostBlockKind, type PostBlock } from '@quaerentor/kernel'
import type { Digest, DigestSection } from './digest.js'
import type { FilledFixedItem } from './fixed-item.js'
import type { Item } from './item.js'
import type { ItemLine, PostMedia, PostTemplate, TemplateLine } from './post-template.js'
import {
  HighlightKind,
  type ItemWriting,
  type MarkedText,
  NO_WRITING,
  type PostWriting,
  segmentsOf,
  type TextSegment
} from './post-writing.js'
import { TemplatePlaceholder } from './template-placeholder.js'
import { TextStyle } from './text-style.js'
import type { TimeWindow } from '@quaerentor/kernel'

/** A post written by the template: its blocks, an empty line between two of them that are not both topics, and the media sent before them. */
export interface RenderedPost {
  readonly blocks: readonly PostBlock[]
  readonly media?: PostMedia
}

/** The languages a post is written in; the values of a bot's language (`uk`, `en`, `ru`, `fr`, `de`, `pl`). */
export const POST_LANGUAGE = {
  Ukrainian: 'uk',
  English: 'en',
  Russian: 'ru',
  French: 'fr',
  German: 'de',
  Polish: 'pl'
} as const
export type PostLanguage = (typeof POST_LANGUAGE)[keyof typeof POST_LANGUAGE]

/** Where and how a post writes its dates and times: the time zone of the bot and the language of its post (I-48). */
export interface PostLocale {
  /** The time zone of the bot (an IANA name such as `Europe/Kyiv`): every date and time of the post is written in it. */
  readonly timeZone: string
  readonly language: PostLanguage
}

/** The moments a post shows, when it is written and the window of its search run (task 6.13, I-32), and the time zone and language they are shown in. */
export interface PostTimes extends PostLocale {
  readonly at: Date
  readonly window: TimeWindow
}

/** The locale that writes the dates of a post in each language: Ukrainian as before, English with the day before the month (`16 December`), Russian with the month in the genitive (`16 декабря`). */
const DATE_LOCALES: Readonly<Record<PostLanguage, string>> = {
  [POST_LANGUAGE.Ukrainian]: 'uk-UA',
  [POST_LANGUAGE.English]: 'en-GB',
  [POST_LANGUAGE.Russian]: 'ru-RU',
  // French `26 décembre` and `samedi`, German `26. Dezember` and `Samstag`, Polish `26 grudnia` (the genitive) and `sobota` (task 26.6)
  [POST_LANGUAGE.French]: 'fr-FR',
  [POST_LANGUAGE.German]: 'de-DE',
  [POST_LANGUAGE.Polish]: 'pl-PL'
}

type Values = Partial<Record<TemplatePlaceholder, string | MarkedText | readonly TextSegment[]>>

/** The time in an item line, with the parentheses around it and the space before: what a line with no time leaves out. */
const TIME_IN_LINE = new RegExp(
  String.raw`\s*(\(\{${TemplatePlaceholder.Time}\}\)|\{${TemplatePlaceholder.Time}\})`,
  'g'
)

/**
 * The post of a digest written by the template ([publishing: writing the post](../../../../docs/product/publishing.md#writing-the-post)): the
 * header and the line under it, with the date and the weekday of the post and the two ends of its run's window, in the bot's time zone; the summary the language model wrote, in a quote after the
 * template's label, when the template has one; each topic as its heading (with its note) and its items in one collapsed quote, a line
 * each, and for a topic in parts each part's name before its items; then the footer, whose generated line (task 6.14) shows the text the model wrote, else its fallback. An item shows the emoji the model
 * wrote for it, else the template's, and the time it was published. A fixed item (task 8.6) is shown by the item line at its position in its topic (after the last item
 * when the topic has fewer), with its own emoji, its filled text as the title, its label as the source and its link, and no time. The text of the template, of the topics, of the items and of the model is escaped, and only the
 * template's formatting, the quotes, the item's link and the highlights (task 6.11: a number in `<code>`, a date underlined) are HTML.
 */
export function renderPost(
  digest: Digest,
  template: PostTemplate,
  { at, window, timeZone, language }: PostTimes,
  writing: PostWriting = NO_WRITING
): RenderedPost {
  const { from, to } = window
  const locale: PostLocale = { timeZone, language }
  // The header gives the day of the post, so the ends of a window inside that day need no date (I-32)
  const dated = [from, to].some((end) => dateTextOf(end, locale) !== dateTextOf(at, locale))
  const dates: Values = {
    [TemplatePlaceholder.Date]: dateTextOf(at, locale),
    [TemplatePlaceholder.Weekday]: weekdayNameOf(at, locale),
    [TemplatePlaceholder.FromTime]: timeTextOf(from, timeZone),
    [TemplatePlaceholder.FromDate]: dateTextOf(from, locale),
    [TemplatePlaceholder.Since]: windowEndOf(from, dated, locale),
    [TemplatePlaceholder.Until]: windowEndOf(to, dated, locale)
  }
  const header = [line(template.header, dates)]
  if (template.subheader !== undefined) {
    header.push(line(template.subheader, dates))
  }
  const blocks: PostBlock[] = [{ kind: PostBlockKind.Lines, lines: header }]
  if (template.summary !== undefined && writing.summary !== undefined) {
    const label = line(template.summary, dates)
    blocks.push({
      kind: PostBlockKind.Lines,
      lines: [`<blockquote>${label} ${markedHtml(writing.summary)}</blockquote>`]
    })
  }
  for (const section of digest.sections) {
    blocks.push({
      kind: PostBlockKind.Quote,
      heading: headingOf(section, template),
      lines: quoteOf(section, template, writing, timeZone)
    })
  }
  if (template.footer !== undefined && template.footer.length > 0) {
    blocks.push({
      kind: PostBlockKind.Lines,
      lines: template.footer.map((footer) =>
        line(footer, {
          ...dates,
          [TemplatePlaceholder.Generated]: writing.generatedText ?? footer.fallback ?? ''
        })
      )
    })
  }
  return template.media === undefined ? { blocks } : { blocks, media: template.media }
}

/** A text escaped for Telegram's HTML, in the text of a message or in the value of an attribute. */
export function escapeHtml(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
}

/** The date of a moment as a post writes it, in a time zone and a language. */
export function dateTextOf(at: Date, { timeZone, language }: PostLocale): string {
  return new Intl.DateTimeFormat(DATE_LOCALES[language], { day: 'numeric', month: 'long', timeZone }).format(at)
}

/** The weekday of a moment as a post writes it, in a time zone and a language, with a capital letter. */
export function weekdayNameOf(at: Date, { timeZone, language }: PostLocale): string {
  const weekday = new Intl.DateTimeFormat(DATE_LOCALES[language], { weekday: 'long', timeZone }).format(at)
  return weekday.charAt(0).toLocaleUpperCase(DATE_LOCALES[language]) + weekday.slice(1)
}

/** The time of a moment as a post writes it, in a time zone. */
export function timeTextOf(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('uk-UA', { hour: '2-digit', minute: '2-digit', timeZone }).format(at)
}

function windowEndOf(end: Date, dated: boolean, locale: PostLocale): string {
  const time = timeTextOf(end, locale.timeZone)
  return dated ? `${time} ${dateTextOf(end, locale)}` : time
}

function headingOf(section: DigestSection, template: PostTemplate): string {
  const { topic } = section
  const heading = line(template.topic, {
    [TemplatePlaceholder.Icon]: topic.icon ?? '',
    [TemplatePlaceholder.Name]: topic.name
  })
  return template.topicNote === undefined || topic.note === undefined
    ? heading
    : `${heading} ${line(template.topicNote, { [TemplatePlaceholder.Note]: topic.note })}`
}

/** The lines of a topic's quote: its items with its fixed items at their positions, or each part's name and its items. */
function quoteOf(section: DigestSection, template: PostTemplate, writing: PostWriting, timeZone: string): string[] {
  const items = (list: readonly Item[]): string[] =>
    list.map((item) => itemLine(template.item, item, writing.items.get(item.id), timeZone))
  return section.parts.length === 0
    ? withFixedItems(items(section.items), section.fixed, template.item)
    : section.parts.flatMap((entry) => [
        line(template.topicPart, { [TemplatePlaceholder.Name]: entry.part.name }),
        ...items(entry.items)
      ])
}

function itemLine(template: ItemLine, item: Item, writing: ItemWriting | undefined, timeZone: string): string {
  const values: Values = {
    [TemplatePlaceholder.Emoji]: writing?.emoji ?? template.emoji ?? '',
    [TemplatePlaceholder.Title]: { text: item.title, highlights: writing?.highlights ?? [] },
    [TemplatePlaceholder.Source]: item.source,
    [TemplatePlaceholder.Summary]: item.summary,
    [TemplatePlaceholder.Time]: timeTextOf(item.publishedAt, timeZone)
  }
  return line(
    template,
    values,
    template.linked === undefined ? undefined : { placeholder: template.linked, href: item.link }
  )
}

/** The lines of a topic's items with the lines of its fixed items inserted, in the order of their positions, each at its own (1 is first). */
function withFixedItems(lines: readonly string[], fixed: readonly FilledFixedItem[], template: ItemLine): string[] {
  const shown = [...lines]
  for (const item of [...fixed].sort((a, b) => a.position - b.position)) {
    shown.splice(Math.min(item.position - 1, shown.length), 0, fixedItemLine(template, item))
  }
  return shown
}

function fixedItemLine(template: ItemLine, item: FilledFixedItem): string {
  const values: Values = {
    [TemplatePlaceholder.Emoji]: item.emoji ?? template.emoji ?? '',
    [TemplatePlaceholder.Title]: item.text,
    [TemplatePlaceholder.Source]: item.label,
    [TemplatePlaceholder.Summary]: ''
  }
  return line(
    { ...template, text: template.text.replaceAll(TIME_IN_LINE, '') },
    values,
    template.linked === undefined ? undefined : { placeholder: template.linked, href: item.link }
  )
}

/** A line of the template with its values, trimmed (an empty value at an edge leaves no space), escaped and styled. */
function line(
  template: TemplateLine,
  values: Values,
  link?: { readonly placeholder: TemplatePlaceholder; readonly href: string }
): string {
  const cased = (text: string): string => (template.upperCase === true ? text.toLocaleUpperCase('uk-UA') : text)
  // Split by a pattern with one group, the text alternates with the placeholders: the odd elements are the placeholders
  const html = template.text
    .split(/\{([^{}]*)\}/)
    .map((part, index) => {
      if (index % 2 === 0) {
        return escapeHtml(cased(part))
      }
      const value = valueHtml(values[part as TemplatePlaceholder], cased)
      return link?.placeholder === part ? `<a href="${escapeHtml(link.href)}">${value}</a>` : value
    })
    .join('')
    .trim()
  return styled(html, template.style)
}

/** A value of a placeholder in HTML, in the line's case: escaped, and a marked text or the pieces of a text with their highlights. */
function valueHtml(
  value: string | MarkedText | readonly TextSegment[] | undefined,
  cased: (text: string) => string
): string {
  if (isSegments(value)) {
    return segmentsHtml(value.map((segment) => ({ ...segment, text: cased(segment.text) })))
  }
  if (typeof value === 'object') {
    return markedHtml({
      text: cased(value.text),
      highlights: value.highlights.map((highlight) => ({ ...highlight, text: cased(highlight.text) }))
    })
  }
  return escapeHtml(cased(value ?? ''))
}

function isSegments(value: string | MarkedText | readonly TextSegment[] | undefined): value is readonly TextSegment[] {
  return Array.isArray(value)
}

/** A marked text in HTML: escaped, its numbers in `<code>` and its dates underlined. */
function markedHtml(marked: MarkedText): string {
  return segmentsHtml(segmentsOf(marked))
}

/** The pieces of a text in HTML: escaped, the numbers in `<code>` and the dates underlined. */
function segmentsHtml(segments: readonly TextSegment[]): string {
  return segments
    .map(({ text, kind }) => {
      const html = escapeHtml(text)
      switch (kind) {
        case HighlightKind.Number:
          return `<code>${html}</code>`
        case HighlightKind.Date:
          return `<u>${html}</u>`
        case undefined:
          return html
      }
    })
    .join('')
}

function styled(html: string, style: TextStyle): string {
  switch (style) {
    case TextStyle.Bold:
      return `<b>${html}</b>`
    case TextStyle.Italic:
      return `<i>${html}</i>`
    case TextStyle.Underline:
      return `<u>${html}</u>`
    case TextStyle.Spoiler:
      return `<tg-spoiler>${html}</tg-spoiler>`
    case TextStyle.Plain:
      return html
  }
}
