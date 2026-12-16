import {
  API_METHOD,
  type ApiMethod,
  type BotConfiguration,
  FIELD_TYPE,
  type FieldType,
  FIXED_ITEM_KIND,
  type FixedItem,
  type FixedItemKind,
  fixedItemSchema,
  type FixedItemTest,
  type RequestSecret,
  type Weekday
} from '@quaerentor/contracts'
import { linesOf } from '@/lib/forms/lines'
import { newIdOf } from './new-id'

// The fixed items of a bot as their editor holds them: every value as the text of its control

export const FIELD_SOURCE = { Path: 'path', Selector: 'selector' } as const
export type FieldSource = (typeof FIELD_SOURCE)[keyof typeof FIELD_SOURCE]

export interface FieldDraft {
  readonly key: string
  readonly name: string
  readonly type: FieldType
  readonly source: FieldSource
  readonly place: string
  readonly request: string
  readonly highlight: boolean
  readonly min: string
  readonly max: string
  readonly decimals: string
  readonly decimalComma: boolean
  readonly maxLength: string
  readonly format: string
  /** What the model reads of a field of an item filled from a search. */
  readonly description: string
}

export interface RequestDraft {
  readonly id: string
  readonly method: ApiMethod
  readonly url: string
  /** One `name=value` a line. */
  readonly query: string
  readonly body: string
  /** One `Name: value` a line. */
  readonly headers: string
  /** One header's name a line. */
  readonly secretHeaders: string
}

export interface ItemDraft {
  readonly key: string
  readonly topicId: string
  readonly kind: FixedItemKind
  readonly text: string
  readonly subject: string
  readonly emoji: string
  readonly position: string
  readonly weekdays: readonly Weekday[]
  readonly link: string
  readonly label: string
  readonly requests: readonly RequestDraft[]
  readonly fields: readonly FieldDraft[]
  readonly query: string
  readonly description: string
  readonly sources: readonly string[]
  readonly lookBackHours: string
  /** The item as it was saved, whose values the editor does not show are kept. */
  readonly saved?: FixedItem
}

const pairsText = (pairs: Readonly<Record<string, string>>, separator: string): string =>
  Object.entries(pairs)
    .map(([name, value]) => `${name}${separator}${value}`)
    .join('\n')

/** The pairs of lines such as `name=value`; a line with no separator is a name with an empty value. */
function pairsOf(text: string, separator: string): Record<string, string> {
  return Object.fromEntries(
    linesOf(text).map((line) => {
      const at = line.indexOf(separator)
      return at < 0 ? [line, ''] : [line.slice(0, at).trim(), line.slice(at + 1).trim()]
    })
  )
}

export function newField(): FieldDraft {
  return {
    key: newIdOf('field'),
    name: '',
    type: FIELD_TYPE.Number,
    source: FIELD_SOURCE.Path,
    place: '',
    request: '',
    highlight: false,
    min: '',
    max: '',
    decimals: '',
    decimalComma: false,
    maxLength: '',
    format: '',
    description: ''
  }
}

export function newRequest(id = newIdOf('request')): RequestDraft {
  return { id, method: API_METHOD.Get, url: '', query: '', body: '', headers: '', secretHeaders: '' }
}

export function newItem(topicId: string, kind: FixedItemKind): ItemDraft {
  return {
    key: newIdOf('item'),
    topicId,
    kind,
    text: '',
    subject: '',
    emoji: '',
    position: '1',
    weekdays: [],
    link: '',
    label: '',
    requests: [newRequest('main')],
    fields: [newField()],
    query: '',
    description: '',
    sources: [],
    lookBackHours: '24'
  }
}

type SavedField = FixedItem['fields'][number]

function fieldDraftOf(field: SavedField, index: number): FieldDraft {
  const selector = 'selector' in field ? field.selector : undefined
  return {
    ...newField(),
    key: `${field.name}-${String(index)}`,
    name: field.name,
    type: field.type,
    source: selector === undefined ? FIELD_SOURCE.Path : FIELD_SOURCE.Selector,
    place: selector ?? ('path' in field ? (field.path ?? '') : ''),
    request: 'request' in field ? (field.request ?? '') : '',
    highlight: field.highlight !== undefined,
    ...(field.type === FIELD_TYPE.Number && {
      min: field.min?.toString() ?? '',
      max: field.max?.toString() ?? '',
      decimals: field.decimals?.toString() ?? '',
      decimalComma: field.decimalComma
    }),
    ...(field.type === FIELD_TYPE.Text && { maxLength: field.maxLength?.toString() ?? '' }),
    ...(field.type === FIELD_TYPE.Date && { format: field.format }),
    description: 'description' in field ? field.description : ''
  }
}

function itemDraftOf(item: FixedItem, topicId: string): ItemDraft {
  const blank = newItem(topicId, item.kind)
  const shared = {
    ...blank,
    key: item.id,
    text: item.text,
    subject: item.subject.join('\n'),
    emoji: item.emoji ?? '',
    position: String(item.position),
    weekdays: item.weekdays ?? [],
    fields: item.fields.map(fieldDraftOf),
    saved: item
  }
  if (item.kind === FIXED_ITEM_KIND.Search) {
    const { query, description, sources, lookBackHours } = item
    return { ...shared, query, description, sources, lookBackHours: String(lookBackHours) }
  }
  return {
    ...shared,
    link: item.link,
    label: item.label,
    requests: item.requests.map((request) => ({
      id: request.id,
      method: request.method,
      url: request.url,
      query: pairsText(request.query, '='),
      body: pairsText(request.body ?? {}, '='),
      headers: pairsText(request.headers, ': '),
      secretHeaders: request.secretHeaders.join('\n')
    }))
  }
}

export const itemDraftsOf = (configuration: BotConfiguration): ItemDraft[] =>
  configuration.topics.flatMap((topic) => topic.fixedItems.map((item) => itemDraftOf(item, topic.id)))

const numberOf = (text: string): number | undefined =>
  text.trim() === '' ? undefined : Number(text.trim().replace(',', '.'))

/** A field as the configuration holds it; what a field's type does not have is left out. */
function fieldOf(field: FieldDraft, item: ItemDraft): Record<string, unknown> {
  const typed =
    field.type === FIELD_TYPE.Number
      ? {
          min: numberOf(field.min),
          max: numberOf(field.max),
          decimals: numberOf(field.decimals),
          decimalComma: field.decimalComma
        }
      : field.type === FIELD_TYPE.Text
        ? { maxLength: numberOf(field.maxLength) }
        : { ...(field.format.trim() !== '' && { format: field.format.trim() }) }
  const shared = {
    name: field.name.trim(),
    type: field.type,
    ...(field.highlight && { highlight: field.type === FIELD_TYPE.Date ? 'date' : 'number' }),
    ...typed
  }
  if (item.kind === FIXED_ITEM_KIND.Search) return { ...shared, description: field.description }
  return {
    ...shared,
    ...(item.requests.length > 1 && { request: field.request }),
    [field.source]: field.place.trim()
  }
}

export function requestOf(request: RequestDraft): Record<string, unknown> {
  const body = pairsOf(request.body, '=')
  return {
    id: request.id,
    method: request.method,
    url: request.url.trim(),
    query: pairsOf(request.query, '='),
    ...(request.method === API_METHOD.Post && Object.keys(body).length > 0 && { body }),
    headers: pairsOf(request.headers, ':'),
    secretHeaders: linesOf(request.secretHeaders)
  }
}

/** An item as the configuration holds it, which the contract then checks. */
export function itemOf(item: ItemDraft): Record<string, unknown> {
  const shared = {
    ...item.saved,
    id: item.saved?.id ?? item.key,
    kind: item.kind,
    text: item.text.trim(),
    subject: linesOf(item.subject),
    emoji: item.emoji.trim() === '' ? undefined : item.emoji.trim(),
    position: numberOf(item.position),
    weekdays: item.weekdays.length === 0 ? undefined : item.weekdays,
    fields: item.fields.map((field) => fieldOf(field, item))
  }
  return item.kind === FIXED_ITEM_KIND.Search
    ? {
        ...shared,
        query: item.query.trim(),
        description: item.description.trim(),
        sources: item.sources,
        lookBackHours: numberOf(item.lookBackHours)
      }
    : { ...shared, link: item.link.trim(), label: item.label.trim(), requests: item.requests.map(requestOf) }
}

/** The configuration with the items of the editor, each in its topic. */
export function withItems(configuration: BotConfiguration, items: readonly ItemDraft[]): BotConfiguration {
  return {
    ...configuration,
    topics: configuration.topics.map((topic) => ({
      ...topic,
      // What the contract refuses stays refused: the form checks each item before it sends
      fixedItems: items.filter((item) => item.topicId === topic.id).map((item) => itemOf(item) as unknown as FixedItem)
    }))
  }
}

/** The parts of an item that a problem is shown at. */
export const ITEM_PROBLEM = [
  'text',
  'subject',
  'position',
  'link',
  'label',
  'query',
  'description',
  'lookBackHours',
  'url',
  'headers',
  'secretHeaders',
  'body',
  'requests',
  'fields',
  'name',
  'path',
  'selector',
  'request',
  'min',
  'max',
  'decimals',
  'maxLength',
  'format'
] as const
export type ItemProblem = (typeof ITEM_PROBLEM)[number]

/** The problems of the items by their place, such as `<item>.requests.0.url`. */
export type ItemProblems = Readonly<Partial<Record<string, ItemProblem>>>

const isProblem = (part: unknown): part is ItemProblem => (ITEM_PROBLEM as readonly unknown[]).includes(part)

export function itemProblemsOf(items: readonly ItemDraft[]): ItemProblems {
  const problems: Record<string, ItemProblem> = {}
  for (const item of items) {
    const parsed = fixedItemSchema.safeParse(itemOf(item))
    for (const { path } of parsed.success ? [] : parsed.error.issues) {
      // A problem of one header or of one line is shown at the control that holds them all
      const at = path.findLastIndex(isProblem)
      const problem = path[at]
      if (isProblem(problem)) problems[[item.key, ...path.slice(0, at + 1)].map(String).join('.')] ??= problem
    }
  }
  return problems
}

/** The name of a saved secret header, as the API lists it. */
export const secretNameOf = (itemId: string, requestId: string, header: string): string =>
  `${itemId}/${requestId}/${header.toLowerCase()}`

/** The values typed for the secret headers of an item's requests, by `<request>/<header>`. */
export type SecretValues = Readonly<Record<string, string>>

/** The secrets to save for an item: those typed for a header that a request still names. */
export function secretsOf(item: ItemDraft, typed: SecretValues): RequestSecret[] {
  return item.requests.flatMap((request) =>
    linesOf(request.secretHeaders).flatMap((header) => {
      const value = typed[secretNameOf(item.key, request.id, header)]?.trim() ?? ''
      return value === '' ? [] : [{ itemId: item.saved?.id ?? item.key, requestId: request.id, header, value }]
    })
  )
}

/** What the test of an item sends: its requests, its fields and the keys typed. */
export function testOf(item: ItemDraft, typed: SecretValues): Record<keyof FixedItemTest, unknown> {
  return {
    requests: item.requests.map(requestOf),
    fields: item.fields.filter((field) => field.name.trim() !== '').map((field) => fieldOf(field, item)),
    secrets: secretsOf(item, typed).map(({ requestId, header, value }) => ({ requestId, header, value }))
  }
}
