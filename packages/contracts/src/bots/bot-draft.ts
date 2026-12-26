import { z } from 'zod'
import {
  botConfigurationSchema,
  type BotConfiguration,
  isInOfferedLanguage,
  LANGUAGE_NOT_OFFERED
} from './bot-configuration.js'

// The draft of a bot's settings (task 21.15): what a bot gathers and how it writes, kept beside the live settings, tried by the test runs
// and published or discarded. The channels with their tokens and modes, the name, the pause and the keys are no part of it.

const positive = z.number().int('must be a whole number').positive('must be more than 0')

/** Which settings a test run, a preview or a test post takes: the draft where the bot has one, or the live settings. */
export const TRY_SETTINGS = { Draft: 'draft', Live: 'live' } as const
export type TrySettings = (typeof TRY_SETTINGS)[keyof typeof TRY_SETTINGS]

/** The choice of settings a request may carry; a request that names none takes the draft when the bot has one. */
export const trySettingsChoiceSchema = z.strictObject({ settings: z.enum(TRY_SETTINGS).optional() }).default({})
export type TrySettingsChoice = z.infer<typeof trySettingsChoiceSchema>

/**
 * A save of the draft: the settings as the editor shows them. The first save names the live version it was made over; a later one names the
 * revision of the draft it read, and is refused when another save passed it.
 */
export const saveDraftSchema = z
  .strictObject({
    version: positive.optional(),
    revision: positive.optional(),
    configuration: botConfigurationSchema.refine(isInOfferedLanguage, LANGUAGE_NOT_OFFERED)
  })
  .refine(({ version, revision }) => version !== undefined || revision !== undefined, {
    path: ['version'],
    error: 'must name the live version the draft is made over, or the revision of the draft'
  })
export type SaveDraft = z.infer<typeof saveDraftSchema>

/** The publishing of the draft that the page read: its revision, and whether it may write over what the live settings gained meanwhile. */
export const publishDraftSchema = z.strictObject({ revision: positive, overwrite: z.boolean().optional() })
export type PublishDraft = z.infer<typeof publishDraftSchema>

/** The draft of a bot, with the live settings and the ones the draft was made over, which the changes are told from. */
export const botDraftSchema = z.object({
  /** The draft as it would be published: its settings over the live channels. None while the bot has no draft. */
  draft: z
    .object({
      revision: positive,
      /** The live version the draft was made over. */
      baseVersion: positive,
      configuration: botConfigurationSchema,
      createdAt: z.iso.datetime(),
      updatedAt: z.iso.datetime()
    })
    .nullable(),
  live: z.object({ version: positive, configuration: botConfigurationSchema }),
  /** The live settings of `draft.baseVersion`: what the draft changes is told from them; none while the bot has no draft. */
  base: botConfigurationSchema.nullable()
})
export type BotDraft = z.infer<typeof botDraftSchema>

/**
 * The settings of a draft as they would go live: the draft's own, over the channels that the bot has now. A channel keeps its address and its
 * mode, and takes the template of the draft; a channel the draft knows and the bot no longer has is dropped, and one the draft does not know
 * keeps its live template.
 */
export function draftOverLive(live: BotConfiguration, draft: BotConfiguration): BotConfiguration {
  const templates = new Map(draft.destinations.map(({ id, template }) => [id, template]))
  return {
    ...draft,
    destinations: live.destinations.map((destination) => ({
      ...destination,
      template: templates.get(destination.id) ?? destination.template
    }))
  }
}

/** What a change of the settings is, by the kind of thing that changed. */
export const CHANGE_KIND = {
  Description: 'description',
  Language: 'language',
  TimeZone: 'time_zone',
  Schedule: 'schedule',
  LookBack: 'look_back',
  ItemLimit: 'item_limit',
  Retention: 'retention',
  Review: 'review',
  ReviewRules: 'review_rules',
  TopicAdded: 'topic_added',
  TopicRemoved: 'topic_removed',
  TopicChanged: 'topic_changed',
  TopicRenamed: 'topic_renamed',
  TopicItemLimit: 'topic_item_limit',
  WordsChanged: 'words_changed',
  ExclusionAdded: 'exclusion_added',
  ExclusionRemoved: 'exclusion_removed',
  ExclusionChanged: 'exclusion_changed',
  NotesChanged: 'notes_changed',
  SourceAdded: 'source_added',
  SourceRemoved: 'source_removed',
  SourceChanged: 'source_changed',
  FeedAdded: 'feed_added',
  FeedRemoved: 'feed_removed',
  BlockedAdded: 'blocked_added',
  BlockedRemoved: 'blocked_removed',
  OutletsChanged: 'outlets_changed',
  RussiaLeftOut: 'russia_left_out',
  RussiaKept: 'russia_kept',
  FixedItemAdded: 'fixed_item_added',
  FixedItemRemoved: 'fixed_item_removed',
  FixedItemChanged: 'fixed_item_changed',
  TemplateChanged: 'template_changed'
} as const
export type ChangeKind = (typeof CHANGE_KIND)[keyof typeof CHANGE_KIND]

/** The value of a switched-off retention, review or topic limit in a change. */
export const OFF = 'off'

/** One change in plain words: its kind, what it is about, and the values it goes from and to, where it has them. */
export interface ConfigurationChange {
  readonly kind: ChangeKind
  readonly subject?: string
  readonly from?: string
  readonly to?: string
}

const change = (kind: ChangeKind, parts: Omit<ConfigurationChange, 'kind'> = {}): ConfigurationChange => ({
  kind,
  ...parts
})

/** Whether two values of a configuration are the same, whatever the order of their keys. */
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  const left = a as Record<string, unknown>
  const right = b as Record<string, unknown>
  const keys = Object.keys(left).filter((key) => left[key] !== undefined)
  const others = Object.keys(right).filter((key) => right[key] !== undefined)
  return keys.length === others.length && keys.every((key) => same(left[key], right[key]))
}

/** The items of `to` that `from` lacks, by id, and those of `from` that `to` lacks, and the ones in both that differ. */
function byId<Item extends { readonly id: string }>(
  from: readonly Item[],
  to: readonly Item[]
): { added: Item[]; removed: Item[]; changed: Item[] } {
  const before = new Map(from.map((item) => [item.id, item]))
  const after = new Map(to.map((item) => [item.id, item]))
  return {
    added: to.filter(({ id }) => !before.has(id)),
    removed: from.filter(({ id }) => !after.has(id)),
    changed: to.filter((item) => {
      const was = before.get(item.id)
      return was !== undefined && !same(was, item)
    })
  }
}

const listed = (values: readonly string[]): string => values.join(', ')

const retentionOf = ({ retention }: BotConfiguration): string => (retention.enabled ? String(retention.days) : OFF)

/** A topic's placement as a name: the topic, and its part where it has parts. */
function placementName(
  configuration: BotConfiguration,
  { topicId, partId }: { topicId: string; partId?: string }
): string {
  const topic = configuration.topics.find(({ id }) => id === topicId)
  const part = topic?.parts.find(({ id }) => id === partId)
  return [topic?.name ?? topicId, part?.name].filter((name) => name !== undefined).join(' / ')
}

function topicChanges(from: BotConfiguration, to: BotConfiguration): ConfigurationChange[] {
  const { added, removed, changed } = byId(from.topics, to.topics)
  const before = new Map(from.topics.map((topic) => [topic.id, topic]))
  return [
    ...added.map(({ name }) => change(CHANGE_KIND.TopicAdded, { subject: name })),
    ...removed.map(({ name }) => change(CHANGE_KIND.TopicRemoved, { subject: name })),
    ...changed.flatMap((topic): ConfigurationChange[] => {
      const was = before.get(topic.id)
      if (was === undefined) return []
      const fixed = byId(was.fixedItems, topic.fixedItems)
      return [
        ...(was.name === topic.name
          ? []
          : [change(CHANGE_KIND.TopicRenamed, { subject: topic.name, from: was.name, to: topic.name })]),
        ...(was.itemLimit === topic.itemLimit
          ? []
          : [
              change(CHANGE_KIND.TopicItemLimit, {
                subject: topic.name,
                from: was.itemLimit === undefined ? OFF : String(was.itemLimit),
                to: topic.itemLimit === undefined ? OFF : String(topic.itemLimit)
              })
            ]),
        ...(same(
          { ...was, name: '', fixedItems: [], itemLimit: undefined },
          { ...topic, name: '', fixedItems: [], itemLimit: undefined }
        )
          ? []
          : [change(CHANGE_KIND.TopicChanged, { subject: topic.name })]),
        ...fixed.added.map(({ id }) => change(CHANGE_KIND.FixedItemAdded, { subject: id, to: topic.name })),
        ...fixed.removed.map(({ id }) => change(CHANGE_KIND.FixedItemRemoved, { subject: id, to: topic.name })),
        ...fixed.changed.map(({ id }) => change(CHANGE_KIND.FixedItemChanged, { subject: id, to: topic.name }))
      ]
    })
  ]
}

function wordsChanges(from: BotConfiguration, to: BotConfiguration): ConfigurationChange[] {
  const key = ({ topicId, partId }: { topicId: string; partId?: string }): string => `${topicId}/${partId ?? ''}`
  const before = new Map(from.include.map((item) => [key(item), item]))
  return to.include.flatMap((item) => {
    const was = before.get(key(item))
    return was === undefined || same(was, item)
      ? []
      : [change(CHANGE_KIND.WordsChanged, { subject: placementName(to, item) })]
  })
}

function exclusionChanges(from: BotConfiguration, to: BotConfiguration): ConfigurationChange[] {
  const before = new Map(from.exclude.map((item) => [item.group, item]))
  const after = new Map(to.exclude.map((item) => [item.group, item]))
  return [
    ...to.exclude
      .filter(({ group }) => !before.has(group))
      .map(({ group }) => change(CHANGE_KIND.ExclusionAdded, { subject: group })),
    ...from.exclude
      .filter(({ group }) => !after.has(group))
      .map(({ group }) => change(CHANGE_KIND.ExclusionRemoved, { subject: group })),
    ...to.exclude
      .filter((item) => {
        const was = before.get(item.group)
        return was !== undefined && !same(was, item)
      })
      .map(({ group }) => change(CHANGE_KIND.ExclusionChanged, { subject: group }))
  ]
}

function sourceChanges(from: BotConfiguration, to: BotConfiguration): ConfigurationChange[] {
  const { added, removed, changed } = byId(from.sources.sources, to.sources.sources)
  const before = new Map(from.sources.sources.map((source) => [source.id, source]))
  const feedsOf = (source: { kind: string; feeds?: readonly { domain: string }[] } | undefined): string[] =>
    source?.feeds?.map(({ domain }) => domain) ?? []
  const blocked = { was: new Set(from.sources.blocked), now: new Set(to.sources.blocked) }
  return [
    ...added.map((source) => change(CHANGE_KIND.SourceAdded, { subject: source.kind })),
    ...removed.map((source) => change(CHANGE_KIND.SourceRemoved, { subject: source.kind })),
    ...changed.flatMap((source): ConfigurationChange[] => {
      const was = before.get(source.id)
      const hadFeeds = new Set(feedsOf(was))
      const hasFeeds = new Set(feedsOf(source))
      const feeds = [
        ...[...hasFeeds]
          .filter((domain) => !hadFeeds.has(domain))
          .map((domain) => change(CHANGE_KIND.FeedAdded, { subject: domain })),
        ...[...hadFeeds]
          .filter((domain) => !hasFeeds.has(domain))
          .map((domain) => change(CHANGE_KIND.FeedRemoved, { subject: domain }))
      ]
      const rest = same({ ...was, feeds: [] }, { ...source, feeds: [] })
      return [...(rest ? [] : [change(CHANGE_KIND.SourceChanged, { subject: source.kind })]), ...feeds]
    }),
    ...to.sources.blocked
      .filter((domain) => !blocked.was.has(domain))
      .map((domain) => change(CHANGE_KIND.BlockedAdded, { subject: domain })),
    ...from.sources.blocked
      .filter((domain) => !blocked.now.has(domain))
      .map((domain) => change(CHANGE_KIND.BlockedRemoved, { subject: domain })),
    ...(same(from.sources.outlets, to.sources.outlets) ? [] : [change(CHANGE_KIND.OutletsChanged)]),
    ...(from.sources.leaveOutRussia === to.sources.leaveOutRussia
      ? []
      : [change(to.sources.leaveOutRussia ? CHANGE_KIND.RussiaLeftOut : CHANGE_KIND.RussiaKept)])
  ]
}

function templateChanges(from: BotConfiguration, to: BotConfiguration): ConfigurationChange[] {
  const before = new Map(from.destinations.map((destination) => [destination.id, destination]))
  return to.destinations
    .filter((destination) => {
      const was = before.get(destination.id)
      return was !== undefined && !same(was.template, destination.template)
    })
    .map(({ channel }) => change(CHANGE_KIND.TemplateChanged, { subject: channel }))
}

/**
 * What differs between two settings of a bot, in the order a person reads a bot: what it gathers, then how it writes, then when it runs. Each
 * change is one line of plain words, never a comparison of code; the same settings differ in none.
 */
export function configurationChanges(from: BotConfiguration, to: BotConfiguration): ConfigurationChange[] {
  return [
    ...(from.description === to.description ? [] : [change(CHANGE_KIND.Description)]),
    ...topicChanges(from, to),
    ...wordsChanges(from, to),
    ...exclusionChanges(from, to),
    ...sourceChanges(from, to),
    ...(same(from.languageNotes, to.languageNotes) ? [] : [change(CHANGE_KIND.NotesChanged)]),
    ...(from.language === to.language ? [] : [change(CHANGE_KIND.Language, { from: from.language, to: to.language })]),
    ...templateChanges(from, to),
    ...(same(from.schedule.times, to.schedule.times)
      ? []
      : [
          change(CHANGE_KIND.Schedule, {
            from: listed([...from.schedule.times].sort()),
            to: listed([...to.schedule.times].sort())
          })
        ]),
    ...(from.timeZone === to.timeZone ? [] : [change(CHANGE_KIND.TimeZone, { from: from.timeZone, to: to.timeZone })]),
    ...(from.lookBackHours === to.lookBackHours
      ? []
      : [change(CHANGE_KIND.LookBack, { from: String(from.lookBackHours), to: String(to.lookBackHours) })]),
    ...(from.itemLimit === to.itemLimit
      ? []
      : [change(CHANGE_KIND.ItemLimit, { from: String(from.itemLimit), to: String(to.itemLimit) })]),
    ...(retentionOf(from) === retentionOf(to)
      ? []
      : [change(CHANGE_KIND.Retention, { from: retentionOf(from), to: retentionOf(to) })]),
    ...(from.reviewBeforePublishing === to.reviewBeforePublishing
      ? []
      : [
          change(CHANGE_KIND.Review, {
            from: from.reviewBeforePublishing ? 'on' : OFF,
            to: to.reviewBeforePublishing ? 'on' : OFF
          })
        ]),
    ...(same(from.reviewRules, to.reviewRules) ? [] : [change(CHANGE_KIND.ReviewRules)])
  ]
}
