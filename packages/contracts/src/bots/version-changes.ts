import { FIXED_ITEM_KIND, NETWORK, SOURCE_KIND } from './configuration-terms.js'
import type { BotConfiguration, SnapshotSettings } from './bot-configuration.js'
import { LIBRARY_DIFFERENCE } from '../bots-library/bots-library.js'
import { secretNamesOfRequest } from './secrets-of-requests.js'
import type { Source } from './sources-schema.js'

// What a version of a bot changed over the one before it (I-204), told in the places of the settings. One place holds the comparison, and the cabinet's
// page of the versions, the admin's (I-205) and the list of differences of the bots library (I-199) all read it: a place that one of them names, the others
// name alike. The comparison never shows a value of a secret, a token or a key: a request's query, headers and body show their names and never their
// values, an address shows no query and no credentials, and a secret shows by its name.

/** The places of the settings that the public sees as well: the library's differences, named once. */
export const SETTINGS_AREA = {
  Language: LIBRARY_DIFFERENCE.Language,
  Gathers: LIBRARY_DIFFERENCE.Gathers,
  Topics: LIBRARY_DIFFERENCE.Topics,
  Words: LIBRARY_DIFFERENCE.Words,
  Exclusions: LIBRARY_DIFFERENCE.Exclusions,
  Notes: LIBRARY_DIFFERENCE.Notes,
  Schedule: LIBRARY_DIFFERENCE.Schedule,
  Limits: LIBRARY_DIFFERENCE.Limits,
  Templates: LIBRARY_DIFFERENCE.Templates,
  Requests: LIBRARY_DIFFERENCE.Requests,
  Sources: LIBRARY_DIFFERENCE.Sources
} as const
export type SettingsArea = (typeof SETTINGS_AREA)[keyof typeof SETTINGS_AREA]

/** Every place that a version tells a change in, in the order the page lists them. */
export const VERSION_AREA = {
  Name: 'name',
  Profile: 'profile',
  Tags: LIBRARY_DIFFERENCE.Tags,
  ...SETTINGS_AREA,
  Channels: 'channels',
  Review: 'review',
  Other: LIBRARY_DIFFERENCE.Other
} as const
export type VersionArea = (typeof VERSION_AREA)[keyof typeof VERSION_AREA]

/** The order of the areas on a page. */
export const VERSION_AREAS: readonly VersionArea[] = [
  VERSION_AREA.Name,
  VERSION_AREA.Profile,
  VERSION_AREA.Tags,
  VERSION_AREA.Gathers,
  VERSION_AREA.Language,
  VERSION_AREA.Topics,
  VERSION_AREA.Words,
  VERSION_AREA.Exclusions,
  VERSION_AREA.Notes,
  VERSION_AREA.Schedule,
  VERSION_AREA.Limits,
  VERSION_AREA.Requests,
  VERSION_AREA.Sources,
  VERSION_AREA.Channels,
  VERSION_AREA.Templates,
  VERSION_AREA.Review,
  VERSION_AREA.Other
]

/**
 * The place of each field of a bot's configuration. A field that the configuration gets later is on this list's type before it compiles, so that it has a place
 * (and, in the page's words, a line) before anyone can save it; the test of the areas names each place's words in every language.
 */
export const AREA_OF_SETTING = {
  description: VERSION_AREA.Gathers,
  tags: VERSION_AREA.Tags,
  language: VERSION_AREA.Language,
  timeZone: VERSION_AREA.Schedule,
  topics: VERSION_AREA.Topics,
  include: VERSION_AREA.Words,
  exclude: VERSION_AREA.Exclusions,
  languageNotes: VERSION_AREA.Notes,
  sources: VERSION_AREA.Sources,
  schedule: VERSION_AREA.Schedule,
  lookBackHours: VERSION_AREA.Limits,
  itemLimit: VERSION_AREA.Limits,
  retention: VERSION_AREA.Limits,
  reviewBeforePublishing: VERSION_AREA.Review,
  reviewRules: VERSION_AREA.Review,
  destinations: VERSION_AREA.Channels,
  keptTemplates: VERSION_AREA.Templates
} as const satisfies Record<keyof BotConfiguration, VersionArea>

/**
 * The words of a line of a change: the key names the line in the page's words, the value is what the settings hold, in text. A coded value (a language, a
 * mode) is a code that the page puts in words by the key.
 */
export const CHANGE_ITEM_KEY = {
  Description: 'description',
  Language: 'language',
  Tag: 'tag',
  Topic: 'topic',
  TopicLimit: 'topicLimit',
  Words: 'words',
  Queries: 'queries',
  Exclude: 'exclude',
  Note: 'note',
  Time: 'time',
  TimeZone: 'timeZone',
  ItemLimit: 'itemLimit',
  LookBackHours: 'lookBackHours',
  RetentionOn: 'retentionOn',
  RetentionOff: 'retentionOff',
  FixedSearch: 'fixedSearch',
  FixedApi: 'fixedApi',
  Request: 'request',
  RequestQuery: 'requestQuery',
  RequestHeaders: 'requestHeaders',
  RequestBody: 'requestBody',
  RequestSecret: 'requestSecret',
  SourceOn: 'sourceOn',
  SourceOff: 'sourceOff',
  Feed: 'feed',
  Blocked: 'blocked',
  LeaveOutRussiaOn: 'leaveOutRussiaOn',
  LeaveOutRussiaOff: 'leaveOutRussiaOff',
  OutletsMinKeptRuns: 'outletsMinKeptRuns',
  OutletsMaxAdded: 'outletsMaxAdded',
  OutletsFindFeedsOn: 'outletsFindFeedsOn',
  OutletsFindFeedsOff: 'outletsFindFeedsOff',
  OutletsAddOn: 'outletsAddOn',
  OutletsAddOff: 'outletsAddOff',
  NeverAdd: 'neverAdd',
  ChannelLive: 'channelLive',
  ChannelTest: 'channelTest',
  ChannelOff: 'channelOff',
  DigestLive: 'digestLive',
  DigestTest: 'digestTest',
  DigestOff: 'digestOff',
  Template: 'template',
  KeptTemplate: 'keptTemplate',
  ReviewOn: 'reviewOn',
  ReviewOff: 'reviewOff',
  ReviewWait: 'reviewWait',
  ReviewWaitNoExpiry: 'reviewWaitNoExpiry',
  ReviewAtEnd: 'reviewAtEnd',
  ReviewFreeItemsOn: 'reviewFreeItemsOn',
  ReviewFreeItemsOff: 'reviewFreeItemsOff'
} as const
export type ChangeItemKey = (typeof CHANGE_ITEM_KEY)[keyof typeof CHANGE_ITEM_KEY]

/** The keys whose value is a code that the page puts in words, by the key and the code. */
export const CODED_ITEM_KEYS: readonly ChangeItemKey[] = [CHANGE_ITEM_KEY.Language, CHANGE_ITEM_KEY.ReviewAtEnd]

/** One line of what a version removed or added in a place. */
export interface ChangeItem {
  readonly key: ChangeItemKey
  readonly value: string
  /** The line is a private source of its user (I-197). */
  readonly private?: true
  /** More of the same line changed than the line tells: the values of a request are never shown, and so are the details of a template. */
  readonly more?: true
}

/** What a version changed in one place: the lines that went and the lines that came. */
export interface AreaChange {
  readonly area: VersionArea
  readonly removed: ChangeItem[]
  readonly added: ChangeItem[]
  /** The same lines in another order, which changes the place with nothing to remove or add. */
  readonly reordered?: true
}

/** What decides which of the lines of a configuration are private: the feeds that its user keeps from the public (I-197), and the sites that a list of domains names (I-219). */
export interface ChangeMarks {
  /** Whether a feed of the settings is private, by its address and by the domain that the settings give it (the schema ties the two together no more than a person does). */
  readonly isPrivateFeed?: (url: string, domain?: string) => boolean
  /** Whether a domain that a list names (the blocked sites, the outlets never to add, the domains of a search) is a site that its user keeps private. */
  readonly isPrivateSite?: (domain: string) => boolean
}

// --- the comparison of values -----------------------------------------------------------------------------------------------------------------------------

const canonical = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(canonical)
  if (typeof value !== 'object' || value === null) return value
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, each]) => each !== undefined)
      .sort(([first], [second]) => (first < second ? -1 : 1))
      .map(([key, each]) => [key, canonical(each)])
  )
}

/** A value as one text, with the keys in order and nothing undefined, so that two values are the same when their texts are. */
const fingerprint = (value: unknown): string => JSON.stringify(canonical(value))

const differs = (first: unknown, second: unknown): boolean => fingerprint(first) !== fingerprint(second)

const topicLimitsOf = (topics: SnapshotSettings['topics']): unknown =>
  topics.map(({ id, itemLimit }) => ({ id, itemLimit }))
const fixedItemsOf = (topics: SnapshotSettings['topics']): unknown =>
  topics.map(({ id, fixedItems }) => ({ id, fixedItems }))
const topicsWithoutRequests = (topics: SnapshotSettings['topics']): unknown =>
  topics.map(({ id, name, icon, note, parts }) => ({ id, name, icon, note, parts }))

/**
 * The places of the settings that two settings differ in, in the order of the bots library's page. The library's differences and the versions' changes both
 * read this, so a place is told alike wherever it is.
 */
export function settingsAreasOf(now: SnapshotSettings, then: SnapshotSettings): SettingsArea[] {
  const checks: readonly (readonly [SettingsArea, boolean])[] = [
    [SETTINGS_AREA.Language, now.language !== then.language],
    [SETTINGS_AREA.Gathers, now.description !== then.description],
    [SETTINGS_AREA.Topics, differs(topicsWithoutRequests(now.topics), topicsWithoutRequests(then.topics))],
    [SETTINGS_AREA.Words, differs(now.include, then.include)],
    [SETTINGS_AREA.Exclusions, differs(now.exclude, then.exclude)],
    [SETTINGS_AREA.Notes, differs(now.languageNotes, then.languageNotes)],
    [SETTINGS_AREA.Schedule, differs(now.schedule, then.schedule) || now.timeZone !== then.timeZone],
    [
      SETTINGS_AREA.Limits,
      now.itemLimit !== then.itemLimit ||
        now.lookBackHours !== then.lookBackHours ||
        differs(now.retention, then.retention) ||
        differs(topicLimitsOf(now.topics), topicLimitsOf(then.topics))
    ],
    [SETTINGS_AREA.Templates, differs(now.templates, then.templates)],
    [SETTINGS_AREA.Requests, differs(fixedItemsOf(now.topics), fixedItemsOf(then.topics))],
    [SETTINGS_AREA.Sources, differs(now.sources, then.sources)]
  ]
  return checks.flatMap(([area, changed]) => (changed ? [area] : []))
}

// --- the lines of a configuration ---------------------------------------------------------------------------------------------------------------------------

/** A line with what makes it the same line in another version (`id`) and what makes it the same line unchanged (`fingerprint`). */
interface Line {
  readonly id: string
  readonly fingerprint: string
  readonly shown: ChangeItem
}

type Lines = Record<VersionArea, Line[]>

const line = (
  id: string,
  key: ChangeItemKey,
  value: string,
  whole: unknown = value,
  extra: Partial<ChangeItem> = {}
): Line => ({
  id,
  fingerprint: fingerprint(whole),
  shown: { key, value, ...extra }
})

/** An address with nothing in it that is a value to keep: no credentials, no query, no fragment; a `?…` says that a query stood there. */
export function safeAddress(address: string): string {
  const hash = address.indexOf('#')
  const withoutFragment = hash < 0 ? address : address.slice(0, hash)
  const question = withoutFragment.indexOf('?')
  const path = question < 0 ? withoutFragment : withoutFragment.slice(0, question)
  // The credentials stand before the last @ of the authority, which ends at the first slash of either kind; a password may hold an @ or a space
  const clean = path.replace(/^(\s*[a-z][a-z0-9+.-]*:[/\\]*)[^/\\]*@/is, '$1').trim()
  return question < 0 ? clean : `${clean}?…`
}

/**
 * The address of a data request or of a fixed item's link, which a key may stand in (a bot's token in the path of Telegram's API, a key before the name of an
 * endpoint): only the host is shown, with `/…` where a path stood.
 */
export function safeRequestAddress(address: string): string {
  const shown = safeAddress(address)
  const host = /^[a-z][a-z0-9+.-]*:[/\\]*[^/\\?]*/i.exec(shown)?.[0] ?? ''
  return shown === host ? host : `${host}/…`
}

const topicLabelOf = (configuration: BotConfiguration, topicId: string, partId?: string): string => {
  const topic = configuration.topics.find(({ id }) => id === topicId)
  const part = topic?.parts.find(({ id }) => id === partId)
  const name = topic?.name ?? topicId
  return part === undefined ? name : `${name} / ${part.name}`
}

const names = (record: Readonly<Record<string, unknown>>): string => Object.keys(record).join(', ')

const textsOf = (template: BotConfiguration['destinations'][number]['template']): string => {
  const { header, subheader, summary, topic, topicNote, topicPart, item, footer } = template
  const single = Object.entries({ header, subheader, summary, topic, topicNote, topicPart, item }).flatMap(
    ([part, each]) => (each === undefined ? [] : [`${part}: ${each.text}`])
  )
  return [...single, ...footer.map(({ text }) => `footer: ${text}`)].join(' | ')
}

/** The value with some of its fields left out. */
const without = <Value extends object, Key extends keyof Value>(value: Value, ...keys: Key[]): Omit<Value, Key> =>
  Object.fromEntries(Object.entries(value).filter(([key]) => !keys.some((left) => left === key))) as Omit<Value, Key>

const channelKeyOf = (network: string, mode: string): ChangeItemKey => {
  const digest = network === NETWORK.Digest
  if (mode === 'test') return digest ? CHANGE_ITEM_KEY.DigestTest : CHANGE_ITEM_KEY.ChannelTest
  if (mode === 'off') return digest ? CHANGE_ITEM_KEY.DigestOff : CHANGE_ITEM_KEY.ChannelOff
  return digest ? CHANGE_ITEM_KEY.DigestLive : CHANGE_ITEM_KEY.ChannelLive
}

function topicLines(configuration: BotConfiguration): Lines['topics'] {
  return configuration.topics.map((topic) => {
    const parts = topic.parts.length === 0 ? '' : ` (${topic.parts.map(({ name }) => name).join(', ')})`
    const note = topic.note === undefined ? '' : ` — ${topic.note}`
    const kept = without(topic, 'itemLimit', 'fixedItems')
    return line(
      `topic:${topic.id}`,
      CHANGE_ITEM_KEY.Topic,
      `${topic.icon === undefined ? '' : `${topic.icon} `}${topic.name}${note}${parts}`,
      kept
    )
  })
}

function limitLines(configuration: BotConfiguration): Lines['limits'] {
  const { retention } = configuration
  return [
    line('itemLimit', CHANGE_ITEM_KEY.ItemLimit, String(configuration.itemLimit)),
    line('lookBackHours', CHANGE_ITEM_KEY.LookBackHours, String(configuration.lookBackHours)),
    retention.enabled
      ? line('retention', CHANGE_ITEM_KEY.RetentionOn, String(retention.days), retention)
      : line('retention', CHANGE_ITEM_KEY.RetentionOff, '', retention),
    ...configuration.topics.flatMap(({ id, name, itemLimit }) =>
      itemLimit === undefined
        ? []
        : [line(`topicLimit:${id}`, CHANGE_ITEM_KEY.TopicLimit, `${name}: ${String(itemLimit)}`, itemLimit)]
    )
  ]
}

function requestLines(configuration: BotConfiguration): Lines['requests'] {
  return configuration.topics.flatMap((topic) =>
    topic.fixedItems.flatMap((item) => {
      const where = `${topic.name} · ${item.id}`
      if (item.kind === FIXED_ITEM_KIND.Search) {
        return [line(`item:${topic.id}:${item.id}`, CHANGE_ITEM_KEY.FixedSearch, `${where}: ${item.query}`, item)]
      }
      const { requests, ...rest } = item
      return [
        line(
          `item:${topic.id}:${item.id}`,
          CHANGE_ITEM_KEY.FixedApi,
          `${where}: ${safeRequestAddress(item.link)}`,
          rest
        ),
        ...requests.flatMap((request) => {
          const at = `${where} / ${request.id}`
          const secrets = secretNamesOfRequest(request)
          const marks = (values: Readonly<Record<string, string>> | undefined): Partial<ChangeItem> =>
            values !== undefined && Object.values(values).some((value) => !/^\{secret:[^{}]*\}$/.test(value))
              ? { more: true }
              : {}
          return [
            line(
              `request:${topic.id}:${item.id}:${request.id}`,
              CHANGE_ITEM_KEY.Request,
              `${at}: ${request.method} ${safeRequestAddress(request.url)}`,
              { method: request.method, url: request.url }
            ),
            ...(Object.keys(request.query).length === 0
              ? []
              : [
                  line(
                    `requestQuery:${topic.id}:${item.id}:${request.id}`,
                    CHANGE_ITEM_KEY.RequestQuery,
                    `${at}: ${names(request.query)}`,
                    request.query,
                    marks(request.query)
                  )
                ]),
            ...(Object.keys(request.headers).length === 0
              ? []
              : [
                  line(
                    `requestHeaders:${topic.id}:${item.id}:${request.id}`,
                    CHANGE_ITEM_KEY.RequestHeaders,
                    `${at}: ${names(request.headers)}`,
                    request.headers,
                    marks(request.headers)
                  )
                ]),
            ...(request.body === undefined
              ? []
              : [
                  line(
                    `requestBody:${topic.id}:${item.id}:${request.id}`,
                    CHANGE_ITEM_KEY.RequestBody,
                    `${at}: ${names(request.body)}`,
                    request.body,
                    marks(request.body)
                  )
                ]),
            ...secrets.map((name) =>
              line(
                `requestSecret:${topic.id}:${item.id}:${request.id}:${name}`,
                CHANGE_ITEM_KEY.RequestSecret,
                `${at}: ${name}`,
                name
              )
            )
          ]
        })
      ]
    })
  )
}

const SOURCE_LABEL: Record<Source['kind'], string> = {
  [SOURCE_KIND.Tavily]: 'Tavily',
  [SOURCE_KIND.GoogleNewsRss]: 'Google News',
  [SOURCE_KIND.BingNewsRss]: 'Bing News',
  [SOURCE_KIND.Rss]: 'RSS'
}

function sourceLines(configuration: BotConfiguration, marks: ChangeMarks): Lines['sources'] {
  const { sources, blocked, leaveOutRussia, outlets } = configuration.sources
  const isPrivateSite = (domain: string): boolean => marks.isPrivateSite?.(domain) === true
  const privateMark = (isPrivate: boolean): Partial<ChangeItem> => (isPrivate ? { private: true } : {})
  return [
    ...sources.flatMap((source) => {
      const label = SOURCE_LABEL[source.kind]
      const domains =
        source.kind === SOURCE_KIND.Tavily && source.domains.length > 0 ? `: ${source.domains.join(', ')}` : ''
      const rest = source.kind === SOURCE_KIND.Rss ? { ...source, feeds: undefined } : source
      // The line says its domains in one text, so one private domain makes the whole line private
      const hidesDomain = source.kind === SOURCE_KIND.Tavily && source.domains.some(isPrivateSite)
      return [
        line(
          `source:${source.id}`,
          source.enabled ? CHANGE_ITEM_KEY.SourceOn : CHANGE_ITEM_KEY.SourceOff,
          `${label}${domains}`,
          rest,
          privateMark(hidesDomain)
        ),
        ...(source.kind === SOURCE_KIND.Rss
          ? source.feeds.map((feed) =>
              line(`feed:${source.id}:${feed.url}`, CHANGE_ITEM_KEY.Feed, safeAddress(feed.url), feed, {
                ...(marks.isPrivateFeed?.(feed.url, feed.domain) === true && { private: true as const })
              })
            )
          : [])
      ]
    }),
    ...blocked.map((site) =>
      line(`blocked:${site}`, CHANGE_ITEM_KEY.Blocked, site, site, privateMark(isPrivateSite(site)))
    ),
    line(
      'leaveOutRussia',
      leaveOutRussia ? CHANGE_ITEM_KEY.LeaveOutRussiaOn : CHANGE_ITEM_KEY.LeaveOutRussiaOff,
      '',
      leaveOutRussia
    ),
    line('outletsMinKeptRuns', CHANGE_ITEM_KEY.OutletsMinKeptRuns, String(outlets.minKeptRuns)),
    line('outletsMaxAdded', CHANGE_ITEM_KEY.OutletsMaxAdded, String(outlets.maxAdded)),
    line(
      'outletsFindFeeds',
      outlets.findFeeds ? CHANGE_ITEM_KEY.OutletsFindFeedsOn : CHANGE_ITEM_KEY.OutletsFindFeedsOff,
      '',
      outlets.findFeeds
    ),
    line(
      'outletsAddByItself',
      outlets.addByItself ? CHANGE_ITEM_KEY.OutletsAddOn : CHANGE_ITEM_KEY.OutletsAddOff,
      '',
      outlets.addByItself
    ),
    ...outlets.neverAdd.map((site) =>
      line(`neverAdd:${site}`, CHANGE_ITEM_KEY.NeverAdd, site, site, privateMark(isPrivateSite(site)))
    )
  ]
}

function channelLines(configuration: BotConfiguration): Lines['channels'] {
  return configuration.destinations.map((destination) => {
    const kept = without(destination, 'template')
    return line(
      `destination:${destination.id}`,
      channelKeyOf(destination.network, destination.mode),
      destination.network === NETWORK.Digest ? '' : destination.channel,
      kept
    )
  })
}

function templateLines(configuration: BotConfiguration): Lines['templates'] {
  return [
    ...configuration.destinations.map((destination) =>
      line(
        `template:${destination.id}`,
        CHANGE_ITEM_KEY.Template,
        `${destination.network === NETWORK.Digest ? NETWORK.Digest : destination.channel}: ${textsOf(destination.template)}`,
        destination.template
      )
    ),
    ...(configuration.keptTemplates ?? []).map(({ network, template }) =>
      line(`kept:${network}`, CHANGE_ITEM_KEY.KeptTemplate, `${network}: ${textsOf(template)}`, template)
    )
  ]
}

function reviewLines(configuration: BotConfiguration): Lines['review'] {
  const { reviewBeforePublishing, reviewRules: rules } = configuration
  return [
    line(
      'review',
      reviewBeforePublishing ? CHANGE_ITEM_KEY.ReviewOn : CHANGE_ITEM_KEY.ReviewOff,
      '',
      reviewBeforePublishing
    ),
    line(
      'reviewWait',
      rules.noExpiry ? CHANGE_ITEM_KEY.ReviewWaitNoExpiry : CHANGE_ITEM_KEY.ReviewWait,
      String(rules.waitHours),
      { waitHours: rules.waitHours, noExpiry: rules.noExpiry }
    ),
    line('reviewAtEnd', CHANGE_ITEM_KEY.ReviewAtEnd, rules.atEnd),
    line(
      'reviewFreeItems',
      rules.freeItems ? CHANGE_ITEM_KEY.ReviewFreeItemsOn : CHANGE_ITEM_KEY.ReviewFreeItemsOff,
      '',
      rules.freeItems
    )
  ]
}

function linesOf(configuration: BotConfiguration, marks: ChangeMarks): Lines {
  return {
    name: [],
    profile: [],
    tags: configuration.tags.map((tag) => line(`tag:${tag}`, CHANGE_ITEM_KEY.Tag, tag)),
    gathers: [line('description', CHANGE_ITEM_KEY.Description, configuration.description)],
    language: [line('language', CHANGE_ITEM_KEY.Language, configuration.language)],
    topics: topicLines(configuration),
    words: configuration.include.flatMap((entry) => {
      const where = topicLabelOf(configuration, entry.topicId, entry.partId)
      const key = `${entry.topicId}/${entry.partId ?? ''}`
      return [
        line(`words:${key}`, CHANGE_ITEM_KEY.Words, `${where}: ${entry.words.join(', ')}`, entry.words),
        line(`queries:${key}`, CHANGE_ITEM_KEY.Queries, `${where}: ${entry.queries.join(' | ')}`, entry.queries)
      ]
    }),
    exclusions: configuration.exclude.map((entry) =>
      line(`exclude:${entry.group}`, CHANGE_ITEM_KEY.Exclude, `${entry.group}: ${entry.words.join(', ')}`)
    ),
    notes: configuration.languageNotes.map((note) => line(`note:${note}`, CHANGE_ITEM_KEY.Note, note)),
    schedule: [
      ...configuration.schedule.times.map((time) => line(`time:${time}`, CHANGE_ITEM_KEY.Time, time)),
      line('timeZone', CHANGE_ITEM_KEY.TimeZone, configuration.timeZone)
    ],
    limits: limitLines(configuration),
    requests: requestLines(configuration),
    sources: sourceLines(configuration, marks),
    channels: channelLines(configuration),
    templates: templateLines(configuration),
    review: reviewLines(configuration),
    other: []
  }
}

/** The lines of a place that went, and those that came; a line whose id stands on both sides but which changed goes and comes with its two readings. */
/** The lines with the same id told apart by their number among them, so that two lines that the settings allow to repeat are two lines. */
function numbered(lines: readonly Line[]): Line[] {
  const seen = new Map<string, number>()
  return lines.map((each) => {
    const count = seen.get(each.id) ?? 0
    seen.set(each.id, count + 1)
    return count === 0 ? each : { ...each, id: `${each.id}#${String(count + 1)}` }
  })
}

function areaChangeOf(area: VersionArea, was: readonly Line[], is: readonly Line[]): AreaChange | null {
  const before = numbered(was)
  const after = numbered(is)
  const wasById = new Map(before.map((each) => [each.id, each]))
  const isById = new Map(after.map((each) => [each.id, each]))
  const goes = before.filter((each) => isById.get(each.id)?.fingerprint !== each.fingerprint)
  const comes = after.filter((each) => wasById.get(each.id)?.fingerprint !== each.fingerprint)
  const sameAsShown = (first: Line, second: Line | undefined): boolean =>
    second !== undefined && fingerprint(first.shown) === fingerprint(second.shown)
  const removed = goes.map((each) =>
    sameAsShown(each, isById.get(each.id)) ? { ...each.shown, more: true as const } : each.shown
  )
  const added = comes.map((each) =>
    sameAsShown(each, wasById.get(each.id)) ? { ...each.shown, more: true as const } : each.shown
  )
  // The lines that stand on both sides, in the order each side has them: another order is a change of its own
  const common = (lines: readonly Line[], other: ReadonlyMap<string, Line>): string[] =>
    lines.filter(({ id }) => other.has(id)).map(({ id }) => id)
  const reordered = differs(common(before, isById), common(after, wasById))
  if (removed.length === 0 && added.length === 0 && !reordered) return null
  return { area, removed, added, ...(reordered && { reordered: true as const }) }
}

/**
 * What a version changed over the one before it, in the places of the settings, with the lines that went and those that came. Nothing for two configurations
 * that are the same; a change that no place names is `other`, so that no change goes unsaid.
 */
export function configurationChangesOf(
  before: BotConfiguration,
  after: BotConfiguration,
  marks: { readonly before?: ChangeMarks; readonly after?: ChangeMarks } = {}
): AreaChange[] {
  const was = linesOf(before, marks.before ?? {})
  const is = linesOf(after, marks.after ?? {})
  const changes = VERSION_AREAS.flatMap((area) => {
    const change = areaChangeOf(area, was[area], is[area])
    return change === null ? [] : [change]
  })
  // A change that no line tells (a setting that this release does not know) is still told
  return changes.length === 0 && differs(before, after)
    ? [{ area: VERSION_AREA.Other, removed: [], added: [] }]
    : changes
}
