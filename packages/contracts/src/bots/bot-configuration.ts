import { z } from 'zod'
import { DEFAULT_REVIEW_RULES, REVIEW_AT_END, REVIEW_WAIT_HOURS, reviewRuleProblem } from '@quaerentor/kernel/terms'
import {
  BOT_LANGUAGE,
  type BotLanguage,
  FIXED_ITEM_KIND,
  MAX_QUERIES_OF_A_TOPIC,
  MAX_SEARCH_QUERY_LENGTH,
  MAX_ITEM_LIMIT,
  MAX_LOOK_BACK_HOURS,
  MIN_MINUTES_BETWEEN_RUNS,
  NETWORK,
  DIGEST_CHANNEL,
  DESTINATION_MODE,
  SOURCE_KIND
} from './configuration-terms.js'
import { isOfferedLanguage } from './languages.js'
import { TELEGRAM_ADDRESS } from './telegram-address.js'
import { fixedItemSchema } from './fixed-item-schema.js'
import { PUBLIC_FIELDS } from './public-fields.js'
import { id, positiveWhole, refuseRepeats, text } from './schema-parts.js'
import { botSourcesSchema } from './sources-schema.js'
import { tagsSchema } from './tags.js'
import { postTemplateSchema } from './template-schema.js'

// The configuration of a bot (the product's bots, The configuration): what the owner's files and environment values of 0.1.0 held, per bot,
// validated by their rules. A run takes the version it starts with (record 0002, rule 4).

const words = z.array(text).min(1, 'must hold at least one word')

/** A topic of a bot, as its posts show it. */
export const topicSchema = z
  .strictObject({
    id,
    name: text,
    icon: text.optional(),
    note: text.optional(),
    /** The most items of this topic one post lists (I-189); absent when its user set none, and then only the post's limit counts. */
    itemLimit: positiveWhole.max(MAX_ITEM_LIMIT, `must be at most ${String(MAX_ITEM_LIMIT)}`).optional(),
    parts: z.array(z.strictObject({ id, name: text })).default([]),
    fixedItems: z.array(fixedItemSchema).default([])
  })
  .superRefine((topic, context) => {
    refuseRepeats(
      topic.parts.map((part) => part.id),
      (index) => ['parts', index, 'id'],
      context
    )
    if (topic.parts.length > 0 && topic.fixedItems.length > 0) {
      context.addIssue({ code: 'custom', path: ['fixedItems'], message: 'a topic shown in parts has no fixed items' })
    }
  })

const includedSchema = z.strictObject({
  topicId: id,
  partId: id.optional(),
  words,
  queries: z
    .array(text.max(MAX_SEARCH_QUERY_LENGTH, `must be at most ${String(MAX_SEARCH_QUERY_LENGTH)} characters`))
    .min(1, 'must hold at least one query')
    .max(MAX_QUERIES_OF_A_TOPIC, `must hold at most ${String(MAX_QUERIES_OF_A_TOPIC)} queries`)
})

const TIME_OF_DAY = /^([01]\d|2[0-3]):([0-5]\d)$/
const MINUTES_OF_A_DAY = 24 * 60

const minutesOf = (time: string): number => Number(time.slice(0, 2)) * 60 + Number(time.slice(3))

/** The times of day of a bot's scheduled runs, in its time zone, each at least two hours from the next, across midnight too. */
export const scheduleSchema = z
  .strictObject({
    times: z.array(z.string().regex(TIME_OF_DAY, 'must be a time of day HH:MM')).min(1, 'must hold at least one time')
  })
  .superRefine(({ times }, context) => {
    if (!times.every((time) => TIME_OF_DAY.test(time))) return
    refuseRepeats(times, (index) => ['times', index], context, 'time')
    const sorted = [...new Set(times)].map(minutesOf).sort((a, b) => a - b)
    // The first time's gap is from the last time of the day before
    const gaps = sorted.map(
      (minute, index) => (index === 0 ? minute + MINUTES_OF_A_DAY : minute) - Number(sorted.at(index - 1))
    )
    if (gaps.some((gap) => gap < MIN_MINUTES_BETWEEN_RUNS)) {
      context.addIssue({
        code: 'custom',
        path: ['times'],
        message: `must be at least ${String(MIN_MINUTES_BETWEEN_RUNS / 60)} hours apart`
      })
    }
  })

/** Whether the runtime knows a time zone by this name, such as Europe/Kyiv. */
export function isTimeZone(name: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: name })
    return name.length > 0
  } catch {
    return false
  }
}

export const timeZoneSchema = z.string().refine(isTimeZone, 'must be a time zone such as Europe/Kyiv')

const CHANNEL_PROBLEM =
  'must be a channel @username or its id, such as -1001234567890; a topic of a group after a slash, such as -1001234567890/42'

/** A Telegram channel: its @username or its id, -100 and digits. */
export const telegramChannelSchema = z.string().regex(TELEGRAM_ADDRESS, CHANNEL_PROBLEM)

/** A destination of a bot: a Telegram channel or group, or the digest, which names no address. */
export const destinationSchema = z
  .strictObject({
    id,
    network: z.enum(NETWORK),
    channel: z.string(),
    template: postTemplateSchema,
    /** A destination stored with no mode is live, as every one was before the modes. */
    mode: z.enum(DESTINATION_MODE).default(DESTINATION_MODE.Live)
  })
  .superRefine(({ network, channel }, context) => {
    const right = network === NETWORK.Digest ? channel === DIGEST_CHANNEL : TELEGRAM_ADDRESS.test(channel)
    if (right) return
    const message = network === NETWORK.Digest ? `must be "${DIGEST_CHANNEL}" for the digest` : CHANNEL_PROBLEM
    context.addIssue({ code: 'custom', path: ['channel'], message })
  })

/** What happens to a post that waits for review (task 24.4): how long, with no expiry at all, what is done at the end, whether items are freed. */
export const reviewRulesSchema = z
  .strictObject({
    /** The hours a post waits, from one to a week; with no expiry, the hours after which its user is reminded once. */
    waitHours: z
      .number()
      .int('must be a whole number')
      .min(REVIEW_WAIT_HOURS.Min, `must be at least ${String(REVIEW_WAIT_HOURS.Min)}`)
      .max(REVIEW_WAIT_HOURS.Max, `must be at most ${String(REVIEW_WAIT_HOURS.Max)}`),
    noExpiry: z.boolean(),
    atEnd: z.enum(REVIEW_AT_END),
    freeItems: z.boolean()
  })
  .superRefine((rules, context) => {
    const problem = reviewRuleProblem(rules)
    if (problem === undefined) return
    context.addIssue({ code: 'custom', path: [rules.noExpiry ? 'noExpiry' : 'freeItems'], message: problem })
  })
export type ReviewRulesInput = z.infer<typeof reviewRulesSchema>

/** The template of a destination with the network it is for, as a snapshot, a public page and a copy hold it. */
export const networkTemplateSchema = z.strictObject({ network: z.enum(NETWORK), template: postTemplateSchema })
export type NetworkTemplate = z.infer<typeof networkTemplateSchema>

const configurationShape = {
  /** What the bot gathers, in words the prompts of the model are made from (0.1.0's scope). */
  description: text.max(2000, 'must be at most 2000 characters'),
  /** The words that the bots library finds the bot by (task 25.1); none by default, so that every stored bot is still read. */
  tags: tagsSchema,
  // Every known language is read, offered or not, so that a stored bot is never unreadable for its language; the requests check that it is offered
  language: z.enum(BOT_LANGUAGE),
  timeZone: timeZoneSchema,
  topics: z.array(topicSchema).min(1, 'must hold at least one topic'),
  include: z.array(includedSchema).min(1, 'must hold at least one topic'),
  exclude: z.array(z.strictObject({ group: text, words })).default([]),
  /** Notes to the model on the language of the post (0.1.0's language rules); the letters of a language are its pack's. */
  languageNotes: z.array(text).default([]),
  sources: botSourcesSchema,
  schedule: scheduleSchema,
  /** The longest time window of a run, in hours (0.1.0's look-back limit). */
  lookBackHours: positiveWhole.max(MAX_LOOK_BACK_HOURS, `must be at most ${String(MAX_LOOK_BACK_HOURS)}`).default(24),
  /** The most items one post lists (0.1.0's item limit). */
  itemLimit: positiveWhole.max(MAX_ITEM_LIMIT, `must be at most ${String(MAX_ITEM_LIMIT)}`).default(30),
  retention: z.strictObject({ enabled: z.boolean(), days: positiveWhole.max(365, 'must be at most 365') }),
  /** Whether a run that would publish waits for its user to publish or discard its post instead (task 24.1); off, the bot publishes on its own. */
  reviewBeforePublishing: z.boolean().default(false),
  /** The rules of the wait (task 24.4); a version stored before them reads as a day, then dropped, the items kept. */
  reviewRules: reviewRulesSchema.default(DEFAULT_REVIEW_RULES),
  destinations: z.array(destinationSchema).default([]),
  /**
   * The templates that a copy of a public bot keeps until its user connects a channel (I-193): the first channel of a network takes the first
   * template of that network, and the template leaves the list. Stored only when there is one, since a version that does not know the field
   * refuses it (0.2.7); a copy of a bot with no channel has none.
   */
  keptTemplates: z.array(networkTemplateSchema).min(1).optional()
}

type Checked = z.infer<z.ZodObject<typeof configurationShape>>
type Shared = Pick<Checked, 'topics' | 'include' | 'sources' | 'destinations'>

const placementKey = ({ topicId, partId }: { topicId: string; partId?: string | undefined }): string =>
  partId === undefined ? topicId : `${topicId}/${partId}`

/** The rules across fields: 0.1.0's checks between the topics file, the criteria and the sources, and the destinations told apart. */
function refuseMismatches(configuration: Shared, context: z.RefinementCtx): void {
  const { topics, include, sources, destinations } = configuration
  refuseRepeats(
    topics.map((topic) => topic.id),
    (index) => ['topics', index, 'id'],
    context
  )
  const expected = topics.flatMap((topic) =>
    topic.parts.length === 0
      ? [topic.id]
      : topic.parts.map((part) => placementKey({ topicId: topic.id, partId: part.id }))
  )
  const named = include.map(placementKey)
  named.forEach((key, index) => {
    if (!expected.includes(key)) {
      context.addIssue({ code: 'custom', path: ['include', index], message: `"${key}" is not a topic of the bot` })
    } else if (named.indexOf(key) !== index) {
      context.addIssue({
        code: 'custom',
        path: ['include', index],
        message: `the topic "${key}" has its words more than once`
      })
    }
  })
  for (const key of expected.filter((key) => !named.includes(key))) {
    context.addIssue({ code: 'custom', path: ['include'], message: `the topic "${key}" has no words to include` })
  }
  const fixed = topics.flatMap((topic, topicIndex) =>
    topic.fixedItems.map((item, index) => ({ item, path: ['topics', topicIndex, 'fixedItems', index] }))
  )
  fixed.forEach(({ item, path }, index) => {
    if (fixed.findIndex((other) => other.item.id === item.id) !== index) {
      context.addIssue({ code: 'custom', path: [...path, 'id'], message: `repeats the fixed item "${item.id}"` })
    }
  })
  const sourceIds = sources.sources.map((source) => source.id)
  for (const { item, path } of fixed) {
    if (item.kind !== FIXED_ITEM_KIND.Search) continue
    item.sources.forEach((source, index) => {
      if (!sourceIds.includes(source)) {
        context.addIssue({
          code: 'custom',
          path: [...path, 'sources', index],
          message: `names "${source}", which is not a source of the bot`
        })
      }
    })
  }
  refuseRepeats(
    destinations.map((destination) => destination.id),
    (index) => ['destinations', index, 'id'],
    context
  )
  refuseRepeats(
    destinations.map((destination) => `${destination.network}:${destination.channel}`),
    (index) => ['destinations', index, 'channel'],
    context,
    'channel'
  )
}

/** A bot's whole configuration, as it is stored and as a run takes it. */
export const botConfigurationSchema = z.strictObject(configurationShape).superRefine(refuseMismatches)

/** The configuration of a new bot: its language and time zone default to its user's, its schedule to the service's (task 13.14). */
export const newBotConfigurationSchema = z
  .strictObject({
    ...configurationShape,
    language: configurationShape.language.optional(),
    timeZone: timeZoneSchema.optional(),
    schedule: scheduleSchema.optional()
  })
  .superRefine(refuseMismatches)

/** Whether a configuration that a request brings is in a language that people are offered: a stored one is read in any language the code knows. */
export const isInOfferedLanguage = ({ language }: { readonly language?: BotLanguage | undefined }): boolean =>
  language === undefined || isOfferedLanguage(language)

export const LANGUAGE_NOT_OFFERED: { path: PropertyKey[]; error: string } = {
  path: ['language'],
  error: 'This language is not offered'
}

export type BotConfiguration = z.infer<typeof botConfigurationSchema>
export type NewBotConfiguration = z.infer<typeof newBotConfigurationSchema>
export type Destination = z.infer<typeof destinationSchema>

/** The destinations that get the posts of the scheduled runs and of "run now": those that are live. */
export const liveDestinations = (destinations: readonly Destination[]): Destination[] =>
  destinations.filter(({ mode }) => mode === DESTINATION_MODE.Live)

/**
 * Whether a bot has destinations and none is live: a scheduled run and "run now" would work for nobody, so they do not start. A bot with no
 * destination at all is not this: it has not been given one yet.
 */
export const noneLive = (destinations: readonly Destination[]): boolean =>
  destinations.length > 0 && liveDestinations(destinations).length === 0

/**
 * Whether a bot has a digest whose owner's own chat is off (task 27.2): the bot's readers may still get its posts through it, so such a bot with readers is
 * not one that works for nobody, and a run starts and its next run is shown (task 27.4).
 */
export const hasOffDigest = (destinations: readonly Pick<Destination, 'network' | 'mode'>[]): boolean =>
  destinations.some(({ network, mode }) => network === NETWORK.Digest && mode === DESTINATION_MODE.Off)

/**
 * The settings of a bot that the bots library keeps in a snapshot (I-199, widened by I-193), field by field and nothing else: a field added to the
 * configuration later is not in a snapshot, and so not public, until someone puts it among the shown or the hidden of `PUBLIC_FIELDS`, and the test of the
 * fields fails until then. The destinations are not in it (their channels, their tokens, their modes), only the network and the template of each, in
 * their order; nor are the tags (a snapshot holds them beside the settings), the review before publishing and the keys. The sources are the bot's own, less
 * the feeds that are private.
 */
export const SNAPSHOT_SETTING_KEYS = PUBLIC_FIELDS.configuration.shown

export const snapshotSettingsSchema = z.object({
  description: configurationShape.description,
  language: configurationShape.language,
  timeZone: configurationShape.timeZone,
  topics: configurationShape.topics,
  include: configurationShape.include,
  exclude: configurationShape.exclude,
  languageNotes: configurationShape.languageNotes,
  sources: configurationShape.sources,
  schedule: configurationShape.schedule,
  lookBackHours: configurationShape.lookBackHours,
  itemLimit: configurationShape.itemLimit,
  retention: configurationShape.retention,
  /** The network and the template of each destination, in the order of the destinations. */
  templates: z.array(networkTemplateSchema)
})
export type SnapshotSettings = z.infer<typeof snapshotSettingsSchema>

/**
 * The settings a snapshot keeps of a configuration. `privateFeeds` are the addresses of the feeds that the bot's user keeps from the public (I-197): they
 * are left out of the bot's sources, and nothing of them is counted.
 */
export const snapshotSettingsOf = (
  configuration: BotConfiguration,
  isPrivateFeed: (address: string) => boolean = () => false
): SnapshotSettings => ({
  description: configuration.description,
  language: configuration.language,
  timeZone: configuration.timeZone,
  topics: configuration.topics,
  include: configuration.include,
  exclude: configuration.exclude,
  languageNotes: configuration.languageNotes,
  sources: {
    ...configuration.sources,
    sources: configuration.sources.sources.map((source) =>
      source.kind === SOURCE_KIND.Rss
        ? { ...source, feeds: source.feeds.filter(({ url }) => !isPrivateFeed(url)) }
        : source
    )
  },
  schedule: configuration.schedule,
  lookBackHours: configuration.lookBackHours,
  itemLimit: configuration.itemLimit,
  retention: configuration.retention,
  templates: configuration.destinations.map(({ network, template }) => ({ network, template }))
})

/**
 * The configuration with a destination added (I-193): when the destination has the first template of a new channel, it takes the first kept template of its
 * network instead, and that template leaves the kept ones (the key goes with the last). A destination that a user gave a template of their own keeps it.
 */
export function withNewDestination(
  configuration: BotConfiguration,
  destination: Destination,
  isFirstTemplate: (template: Destination['template']) => boolean
): BotConfiguration {
  const { keptTemplates, ...rest } = configuration
  const kept = keptTemplates ?? []
  const index = kept.findIndex(({ network }) => network === destination.network)
  const taken = index >= 0 && isFirstTemplate(destination.template) ? kept[index] : undefined
  const remaining = taken === undefined ? kept : kept.filter((_each, position) => position !== index)
  return {
    ...rest,
    ...(remaining.length > 0 && { keptTemplates: remaining }),
    destinations: [
      ...configuration.destinations,
      taken === undefined ? destination : { ...destination, template: taken.template }
    ]
  }
}

/** The template that a test run of a bot with no channel writes by: the first kept one of a copy, else a new channel's. */
export const firstTemplateOf = (
  configuration: Pick<BotConfiguration, 'keptTemplates'>
): Destination['template'] | undefined => configuration.keptTemplates?.[0]?.template
