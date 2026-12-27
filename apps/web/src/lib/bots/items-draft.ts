import {
  hostOfRequest,
  originOfRequest,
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
  secretNamesOf,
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
  /** One `Name: value` a line; a value may hold `{secret:NAME}`. */
  readonly headers: string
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
  return { id, method: API_METHOD.Get, url: '', query: '', body: '', headers: '' }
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
      headers: pairsText(request.headers, ': ')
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
    headers: pairsOf(request.headers, ':')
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

/** The values typed for the secrets of the bot's requests, by their names; they stay in the page's memory, for the tests. */
export type SecretValues = Readonly<Record<string, string>>

/** The names of the secrets that a request uses in the parts that the form shows (the body counts for a POST alone), each once. */
export function secretNamesOfRequestDraft(request: RequestDraft): string[] {
  const parts = [
    request.url,
    request.query,
    request.headers,
    ...(request.method === API_METHOD.Post ? [request.body] : [])
  ]
  return [...new Set(parts.flatMap(secretNamesOf))]
}

/** The names of the secrets that the requests of an item use, each once; none for an item filled by a search. */
export const secretNamesOfItem = (item: ItemDraft): string[] =>
  item.kind === FIXED_ITEM_KIND.Api ? [...new Set(item.requests.flatMap(secretNamesOfRequestDraft))] : []

/** A request of the form that uses a secret: its topic's name, and the numbers of its item in the topic and of the request in the item. */
export interface SecretUseOnPage {
  readonly name: string
  readonly topic: string
  readonly item: number
  readonly request: number
  /** The host that the request's address names, where the value of the secret is sent (I-193); none while the address cannot be read. */
  readonly host: string
  /** The origin that the request's address names, which a value is given for (22.2); none while the address cannot be read or is not HTTPS. */
  readonly origin: string | null
}

/** The origins that each secret is used at, by its name: the origins that a value saved now is given for (22.2). */
export type SecretOrigins = Readonly<Record<string, readonly string[]>>

/** The origins of the requests that use each secret, each once. */
export function secretOriginsOfUses(uses: readonly SecretUseOnPage[]): SecretOrigins {
  const origins: Record<string, string[]> = {}
  for (const { name, origin } of uses) {
    const known = (origins[name] ??= [])
    if (origin !== null && !known.includes(origin)) known.push(origin)
  }
  return origins
}

/** The origins that a request of the form sends a saved secret to and the value was not given for: it is given again for them. */
export function unboundOrigins(
  saved: { readonly origins: readonly string[] } | undefined,
  used: readonly string[]
): string[] {
  return saved === undefined ? [] : used.filter((origin) => !saved.origins.includes(origin))
}

/** The uses of the secrets in the items of the form, as the form numbers them: the items of each topic from 1, and the requests of each item. */
export function secretUsesOfItems(
  topics: readonly { readonly id: string; readonly name: string }[],
  items: readonly ItemDraft[]
): SecretUseOnPage[] {
  return topics.flatMap((topic) =>
    items
      .filter((item) => item.topicId === topic.id)
      .flatMap((item, itemIndex) =>
        item.kind === FIXED_ITEM_KIND.Api
          ? item.requests.flatMap((request, requestIndex) =>
              secretNamesOfRequestDraft(request).map((name) => ({
                name,
                topic: topic.name,
                item: itemIndex + 1,
                request: requestIndex + 1,
                host: hostOfRequest(request.url) ?? '?',
                origin: originOfRequest(request.url)
              }))
            )
          : []
      )
  )
}

/** What the test of an item sends: its requests, its fields and the values typed for the secrets they use. */
export function testOf(item: ItemDraft, typed: SecretValues): Record<keyof FixedItemTest, unknown> {
  return {
    requests: item.requests.map(requestOf),
    fields: item.fields.filter((field) => field.name.trim() !== '').map((field) => fieldOf(field, item)),
    secrets: secretNamesOfItem(item).flatMap((name) => {
      const value = typed[name]?.trim() ?? ''
      return value === '' ? [] : [{ name, value }]
    })
  }
}
