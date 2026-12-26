import { BOT_LANGUAGE, type BotLanguage, FIXED_ITEM_KIND, type PostPreviewRequest } from '@quaerentor/contracts'
import { composeDigest } from '../domain/digest.js'
import { filledText } from '../domain/fixed-item-values.js'
import type { FilledFixedItem } from '../domain/fixed-item.js'
import { type Item, takeItem } from '../domain/item.js'
import { type Highlight, HighlightKind, type MarkedText, type PostWriting } from '../domain/post-writing.js'
import { type RenderedPost, renderPost } from '../domain/render-post.js'

const HOUR = 3_600_000
/** The window of the sample's run: the most usual one, of a bot that runs twice a day. */
const WINDOW_HOURS = 12
const SOURCE = 'example.com'
const LINK = `https://${SOURCE}/`
/** What a field of a fixed item shows before a run fills it. */
const UNKNOWN_VALUE = '…'

interface Sample {
  /** The items of each topic, and of each part of one, the first with what the model would highlight. */
  readonly items: readonly MarkedText[]
  /** The text of an item, for a template that shows it. */
  readonly itemSummary: string
  /** The summary the model would write at the top of the post. */
  readonly summary: string
}

const number = (text: string): Highlight => ({ kind: HighlightKind.Number, text })
const date = (text: string): Highlight => ({ kind: HighlightKind.Date, text })

const SAMPLES: Readonly<Record<BotLanguage, Sample>> = {
  [BOT_LANGUAGE.Ukrainian]: {
    items: [
      {
        text: 'Приклад: зміни торкнуться 120 тисяч людей з 1 січня',
        highlights: [number('120 тисяч'), date('1 січня')]
      },
      { text: 'Приклад ще однієї знахідки цієї теми', highlights: [] }
    ],
    itemSummary: 'Короткий зміст знахідки.',
    summary: 'тут мовна модель одним-двома реченнями розповість про найважливіше.'
  },
  [BOT_LANGUAGE.English]: {
    items: [
      {
        text: 'A sample: the change affects 120 thousand people from 1 January',
        highlights: [number('120 thousand'), date('1 January')]
      },
      { text: 'A sample of one more item of this topic', highlights: [] }
    ],
    itemSummary: 'What the item says, in short.',
    summary: 'here the language model tells what matters most in a sentence or two.'
  },
  [BOT_LANGUAGE.Russian]: {
    items: [
      {
        text: 'Пример: изменения коснутся 120 тысяч человек с 1 января',
        highlights: [number('120 тысяч'), date('1 января')]
      },
      { text: 'Пример ещё одной находки этой темы', highlights: [] }
    ],
    itemSummary: 'Краткое содержание находки.',
    summary: 'здесь языковая модель одним-двумя предложениями расскажет о самом важном.'
  },
  // The samples of the three below were read again with the pack of each language (task 26.6)
  [BOT_LANGUAGE.French]: {
    items: [
      {
        text: 'Exemple : le changement concernera 120 000 personnes à partir du 1er janvier',
        highlights: [number('120 000 personnes'), date('1er janvier')]
      },
      { text: 'Exemple d’un autre élément de ce sujet', highlights: [] }
    ],
    itemSummary: 'Ce que dit l’élément, en bref.',
    summary: 'ici, le modèle de langage résume l’essentiel en une ou deux phrases.'
  },
  [BOT_LANGUAGE.German]: {
    items: [
      {
        text: 'Beispiel: Die Änderung betrifft ab dem 1. Januar 120 000 Menschen',
        highlights: [number('120 000 Menschen'), date('1. Januar')]
      },
      { text: 'Beispiel für einen weiteren Eintrag zu diesem Thema', highlights: [] }
    ],
    itemSummary: 'Was der Eintrag sagt, in Kürze.',
    summary: 'hier fasst das Sprachmodell in ein bis zwei Sätzen das Wichtigste zusammen.'
  },
  [BOT_LANGUAGE.Polish]: {
    items: [
      {
        text: 'Przykład: zmiana dotknie 120 tysięcy osób od 1 stycznia',
        highlights: [number('120 tysięcy osób'), date('1 stycznia')]
      },
      { text: 'Przykład kolejnej pozycji z tego tematu', highlights: [] }
    ],
    itemSummary: 'Co mówi ta pozycja, w skrócie.',
    summary: 'tutaj model językowy w jednym lub dwóch zdaniach opowie o tym, co najważniejsze.'
  }
}

type SampledBot = PostPreviewRequest
type SampledTopic = SampledBot['topics'][number]

const fixedItemsOf = (topic: SampledTopic): FilledFixedItem[] =>
  topic.fixedItems.map(({ id, kind, position, emoji, text, subject, fields, ...item }) => ({
    id,
    topicId: topic.id,
    position,
    subject,
    ...(emoji !== undefined && { emoji }),
    text: filledText(
      text,
      new Map(
        fields.map(({ name, highlight }) => [
          name,
          { text: UNKNOWN_VALUE, ...(highlight !== undefined && { highlight }) }
        ])
      )
    ),
    link: LINK,
    label: kind === FIXED_ITEM_KIND.Api && 'label' in item ? item.label : SOURCE
  }))

/**
 * The post that a template makes of sample items, as `renderPost` writes the post of a run: every topic with its parts and its fixed items,
 * and every line of the template. The footer's generated line shows its fallback, as no model is asked.
 */
export function renderSamplePost({ template, topics, language, timeZone }: SampledBot, at: Date): RenderedPost {
  const sample = SAMPLES[language]
  const places = topics.flatMap(({ id, parts }) =>
    parts.length === 0 ? [{ topicId: id }] : parts.map((part) => ({ topicId: id, partId: part.id }))
  )
  const shown = places.flatMap((placement, place) =>
    sample.items.map(({ text, highlights }, index) => ({
      item: takeItem({
        id: `${String(place)}-${String(index)}`,
        runId: 'sample',
        title: text,
        link: LINK,
        source: SOURCE,
        summary: sample.itemSummary,
        publishedAt: new Date(at.getTime() - (index + 1) * HOUR),
        placement,
        importance: sample.items.length - index
      }),
      highlights
    }))
  )
  const items: Item[] = shown.map(({ item }) => item)
  // Every sample is listed: the most items of a post are a rule of its run, not of its template
  const digest = composeDigest(items, topics, items.length, topics.flatMap(fixedItemsOf))
  const writing: PostWriting = {
    items: new Map(shown.map(({ item, highlights }) => [item.id, { highlights }])),
    summary: { text: sample.summary, highlights: [] }
  }
  const window = { from: new Date(at.getTime() - WINDOW_HOURS * HOUR), to: at }
  return renderPost(
    digest ?? { sections: [], listed: [], skipped: [] },
    template,
    { at, window, timeZone, language },
    writing
  )
}
