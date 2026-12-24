import {
  type BotConfiguration,
  type BotLanguage,
  type MediaKind,
  placeholdersOf,
  type PostPreviewRequest,
  type PostTemplate,
  TEMPLATE_PLACEHOLDER,
  TEXT_STYLE,
  type TextStyle
} from '@quaerentor/contracts'
import { newIdOf } from './new-id'

// What the editor of a bot's post holds while its user types, and how it maps to the bot's configuration and back. An empty text stands for
// what the configuration leaves out: a line that is optional, an icon, a note.

export interface LineDraft {
  readonly text: string
  readonly style: TextStyle
  readonly upperCase: boolean
}

/** Which part of an item's line links to the item: none when empty. */
export type LinkedDraft = NonNullable<PostTemplate['item']['linked']> | ''

export interface ItemLineDraft extends LineDraft {
  readonly linked: LinkedDraft
  readonly emoji: string
}

export interface FooterLineDraft extends LineDraft {
  /** Tells the lines apart on the page; the configuration has no id of a line. */
  readonly key: string
  readonly prompt: string
  readonly fallback: string
  readonly maxLength: string
}

/** The lines of a template that are one text each, in the order of a post. */
export const TEMPLATE_LINES = ['header', 'subheader', 'summary', 'topic', 'topicNote', 'topicPart'] as const
export type TemplateLineName = (typeof TEMPLATE_LINES)[number]

export interface TemplateDraft extends Readonly<Record<TemplateLineName, LineDraft>> {
  readonly item: ItemLineDraft
  readonly footer: readonly FooterLineDraft[]
  readonly mediaKind: MediaKind | ''
  readonly mediaUrl: string
}

export interface DestinationDraft {
  readonly id: string
  readonly channel: string
  readonly template: TemplateDraft
}

export interface TopicLookDraft {
  readonly id: string
  readonly name: string
  readonly icon: string
  readonly note: string
  /** The most items of the topic one post lists; empty when the topic has no limit of its own (I-189). */
  readonly itemLimit: string
}

export interface PostDraft {
  readonly language: BotLanguage
  /** The most items one post lists. */
  readonly itemLimit: string
  /** The notes to the model on the language, one a line. */
  readonly languageNotes: string
  readonly topics: readonly TopicLookDraft[]
  readonly destinations: readonly DestinationDraft[]
}

type Line = PostTemplate['header']
type FooterLine = PostTemplate['footer'][number]

const NO_LINE: LineDraft = { text: '', style: TEXT_STYLE.Plain, upperCase: false }

const lineDraftOf = (line: Line | undefined): LineDraft =>
  line === undefined ? NO_LINE : { text: line.text, style: line.style, upperCase: line.upperCase === true }

function templateDraftOf(template: PostTemplate): TemplateDraft {
  const { header, subheader, summary, topic, topicNote, topicPart, item, footer, media } = template
  return {
    header: lineDraftOf(header),
    subheader: lineDraftOf(subheader),
    summary: lineDraftOf(summary),
    topic: lineDraftOf(topic),
    topicNote: lineDraftOf(topicNote),
    topicPart: lineDraftOf(topicPart),
    item: { ...lineDraftOf(item), linked: item.linked ?? '', emoji: item.emoji ?? '' },
    footer: footer.map((line, index) => ({
      ...lineDraftOf(line),
      key: `footer-${String(index)}`,
      prompt: line.prompt ?? '',
      fallback: line.fallback ?? '',
      maxLength: line.maxLength === undefined ? '' : String(line.maxLength)
    })),
    mediaKind: media?.kind ?? '',
    mediaUrl: media?.url ?? ''
  }
}

/** What the editor shows of a bot's configuration. */
export function postDraftOf(configuration: BotConfiguration): PostDraft {
  const { language, itemLimit, languageNotes, topics, destinations } = configuration
  return {
    language,
    itemLimit: String(itemLimit),
    languageNotes: languageNotes.join('\n'),
    topics: topics.map(({ id, name, icon, note, itemLimit: own }) => ({
      id,
      name,
      icon: icon ?? '',
      note: note ?? '',
      itemLimit: own === undefined ? '' : String(own)
    })),
    destinations: destinations.map(({ id, channel, template }) => ({
      id,
      channel,
      template: templateDraftOf(template)
    }))
  }
}

export function newFooterLine(): FooterLineDraft {
  return { ...NO_LINE, key: newIdOf('footer'), prompt: '', fallback: '', maxLength: '' }
}

/** Whether the language model writes a part of a footer's line: its text holds the place for it. */
export const isGenerated = ({ text }: LineDraft): boolean =>
  placeholdersOf(text).includes(TEMPLATE_PLACEHOLDER.Generated)

const lineOf = ({ text, style, upperCase }: LineDraft): Line => ({
  text: text.trim(),
  style,
  ...(upperCase && { upperCase })
})

/** An optional line: nothing when its text is empty. */
const optionalLine = <Name extends TemplateLineName>(name: Name, draft: TemplateDraft): Partial<Record<Name, Line>> =>
  draft[name].text.trim() === '' ? {} : ({ [name]: lineOf(draft[name]) } as Record<Name, Line>)

const footerLineOf = (draft: FooterLineDraft): FooterLine => ({
  ...lineOf(draft),
  // What the model is asked goes with the place for its answer
  ...(isGenerated(draft) && {
    ...(draft.prompt.trim() !== '' && { prompt: draft.prompt.trim() }),
    ...(draft.fallback.trim() !== '' && { fallback: draft.fallback.trim() }),
    ...(draft.maxLength.trim() !== '' && { maxLength: Number(draft.maxLength) })
  })
})

export function templateOf(draft: TemplateDraft): PostTemplate {
  const { header, topic, topicPart, item, footer, mediaKind, mediaUrl } = draft
  return {
    header: lineOf(header),
    ...optionalLine('subheader', draft),
    ...optionalLine('summary', draft),
    topic: lineOf(topic),
    ...optionalLine('topicNote', draft),
    topicPart: lineOf(topicPart),
    item: {
      ...lineOf(item),
      ...(item.linked !== '' && { linked: item.linked }),
      ...(item.emoji.trim() !== '' && { emoji: item.emoji.trim() })
    },
    footer: footer.map(footerLineOf),
    ...(mediaKind !== '' && { media: { kind: mediaKind, url: mediaUrl.trim() } })
  }
}

type Topic = BotConfiguration['topics'][number]

function withLook({ id, name, parts, fixedItems }: Topic, looks: readonly TopicLookDraft[]): Topic {
  const look = looks.find((other) => other.id === id)
  const icon = look?.icon.trim() ?? ''
  const note = look?.note.trim() ?? ''
  const limit = look?.itemLimit.trim() ?? ''
  return {
    id,
    name,
    ...(icon !== '' && { icon }),
    ...(note !== '' && { note }),
    ...(limit !== '' && { itemLimit: Number(limit) }),
    parts,
    fixedItems
  }
}

/** The configuration with the post of the editor; what the editor does not show stays as it is. */
export function withPost(configuration: BotConfiguration, draft: PostDraft): BotConfiguration {
  return {
    ...configuration,
    language: draft.language,
    itemLimit: Number(draft.itemLimit),
    languageNotes: draft.languageNotes
      .split('\n')
      .map((note) => note.trim())
      .filter((note) => note !== ''),
    topics: configuration.topics.map((topic) => withLook(topic, draft.topics)),
    destinations: configuration.destinations.map((destination) => {
      const changed = draft.destinations.find(({ id }) => id === destination.id)
      return changed === undefined ? destination : { ...destination, template: templateOf(changed.template) }
    })
  }
}

/** What the API shows the post of a destination from, before the draft is saved. */
export function previewRequestOf(
  configuration: BotConfiguration,
  draft: PostDraft,
  destination: DestinationDraft
): PostPreviewRequest {
  const { language, timeZone, topics } = withPost(configuration, draft)
  return { language, timeZone, topics, template: templateOf(destination.template) }
}
