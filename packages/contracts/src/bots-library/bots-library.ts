import { BOT_REVIEW_STATE, COVER_COLOR, LIBRARY_KIND, MAX_PROFILE_DESCRIPTION_LENGTH } from '@quaerentor/kernel/terms'
import { z } from 'zod'
import { BOT_LANGUAGE } from '../bots/configuration-terms.js'
import { snapshotSettingsSchema } from '../bots/bot-configuration.js'
import { postTemplateSchema } from '../bots/template-schema.js'
import { limitSchema } from '../plans/limits.js'
import { publicChannelOfferSchema, publicChannelSchema, publicChannelsInputSchema } from './public-channels.js'
export {
  BOT_IMAGE_FOLDER,
  BOT_REVIEW_STATE,
  COVER_COLOR,
  MAX_PROFILE_DESCRIPTION_LENGTH,
  MAX_PUBLIC_CHANNEL_NAME_LENGTH,
  MAX_PUBLIC_CHANNELS,
  MAX_TAG_LENGTH,
  MAX_TAGS_OF_A_BOT,
  type BotReviewState,
  type CoverColor
} from '@quaerentor/kernel/terms'

// The bots library (task 25.1): a bot's public profile as its owner edits it, and the public view of a bot, which is a list of what may be
// shown and nothing else. A field added to a bot's settings later is hidden until someone puts it on this list.

const review = z.enum(Object.values(BOT_REVIEW_STATE))
const coverColor = z.enum(Object.values(COVER_COLOR))

/** Why a user's bot is not in the library, or why it may not be put there; what the owner is told. */
export const PUBLISH_BLOCK = {
  /** An admin blocked the bot. */
  BotBlocked: 'bot-blocked',
  /** An admin took the user's right to publish. */
  UserMayNotPublish: 'user-may-not-publish',
  /** The user has no name, and the bot is not anonymous: an email never takes the place of a name. */
  AuthorUnnamed: 'author-unnamed',
  /** The account is blocked, waits on the waiting list or is being deleted. */
  AccountNotActive: 'account-not-active'
} as const
export type PublishBlock = (typeof PUBLISH_BLOCK)[keyof typeof PUBLISH_BLOCK]

/**
 * What a bot's settings differ in from its snapshot in the library (I-199), as the names of the places of the page: what the button "Update in the
 * library" would change. `other` is a change of the settings that no place above names.
 */
export const LIBRARY_DIFFERENCE = {
  Name: 'name',
  Tags: 'tags',
  Description: 'description',
  Image: 'image',
  Cover: 'cover',
  Language: 'language',
  Gathers: 'gathers',
  Topics: 'topics',
  Words: 'words',
  Exclusions: 'exclusions',
  Notes: 'notes',
  Schedule: 'schedule',
  Limits: 'limits',
  Templates: 'templates',
  Requests: 'requests',
  Sources: 'sources',
  /** The Telegram channels that the page offers to join (I-243). */
  PublicChannels: 'public-channels',
  Other: 'other'
} as const
export type LibraryDifference = (typeof LIBRARY_DIFFERENCE)[keyof typeof LIBRARY_DIFFERENCE]
export const libraryDifferenceSchema = z.enum(LIBRARY_DIFFERENCE)

/** Where a bot's snapshot stands (I-199), as its owner reads it. */
export const snapshotStateSchema = z.object({
  /** When the snapshot that everyone reads was made; none while the bot has none (not published, or waiting for its first review). */
  publicAt: z.iso.datetime().nullable(),
  /** When the snapshot that waits for an admin was made: the first publishing, or an update; none when nothing waits. */
  waitingAt: z.iso.datetime().nullable(),
  /** What the bot as it is saved differs in from its newest snapshot (the one that waits, else the public one); empty when it is up to date. */
  differences: z.array(libraryDifferenceSchema),
  /** The reason an admin gave when they rejected the last update, which leaves the public snapshot public; none otherwise. */
  rejectedReason: z.string().nullable(),
  /** How many posts of the bot since it was published are not shown, because they were made with settings that are not published. */
  hiddenRuns: z.number().int().nonnegative(),
  /**
   * Whether the user made none of what differs by hand (I-203): every version of the bot since its newest snapshot was made by the service itself, as a
   * source that its runs found. It is told with the differences, so that the cabinet says which change waits and why.
   */
  automatic: z.boolean(),
  /**
   * Whether a snapshot waits for an admin's review (I-211): an update of a public bot, or a first publishing no admin has rejected. Only one waits at a
   * time, so while it does "Update in the library" is locked, and the user may take an update back.
   */
  locked: z.boolean()
})
export type SnapshotState = z.infer<typeof snapshotStateSchema>

/** A bot's public profile as its owner sees it, with what the admins set beside it. */
export const botProfileSchema = z.object({
  botId: z.uuid(),
  /** Whether the user switched the bot into the library; it may still be hidden (`public`). */
  published: z.boolean(),
  publishedAt: z.iso.datetime().nullable(),
  /** Published without the author's name and avatar. */
  anonymous: z.boolean(),
  description: z.string(),
  /** The path of the image, none until one is set. */
  image: z.string().nullable(),
  /** The cover: the path of an image, or a colour of the list; both none for a bot with no cover. */
  coverImage: z.string().nullable(),
  coverColor: coverColor.nullable(),
  /** What the admins set: the state of the review, and the reason of a rejection. */
  review,
  reviewReason: z.string().nullable(),
  /**
   * Whether the review before the library holds for this user now, so that a bot they publish waits for an admin (task 25.10). It says nothing of
   * which rule holds, which is the admins' business alone.
   */
  reviewRequired: z.boolean(),
  /** The reason an admin blocked the bot with, none when it is not blocked. */
  blockedReason: z.string().nullable(),
  blocked: z.boolean(),
  /** Whether the user may publish, and the reason the admins gave when they took the right. */
  mayPublish: z.boolean(),
  mayPublishReason: z.string().nullable(),
  /** Whether everyone sees the bot now (the one rule of the library). */
  public: z.boolean(),
  /** What keeps the bot from being published or from being seen, none when nothing does. */
  blockedBy: z.enum(Object.values(PUBLISH_BLOCK)).nullable(),
  /** The name the page would show as the author's: the account's name, never its email; none when the user has none. */
  authorName: z.string().nullable(),
  /** Whether the service keeps files: with no file storage no image can be set, and the page offers the colours alone (task 25.2). */
  imagesAvailable: z.boolean(),
  /** The public page shows no history of runs (I-199); it holds at once. */
  hideRuns: z.boolean(),
  /** The snapshot follows the sources that the bot's runs find, when no change by hand waits (I-203); on by default, for each bot. */
  autoUpdate: z.boolean(),
  /** The live Telegram channels of the bot that may be shown on its public page, each with its switch and the presses of its button (I-243). */
  channels: z.array(publicChannelOfferSchema),
  /** The snapshot of the bot in the library and what differs from it (I-199): the description and the pictures above are of the bot as it is saved, not of the snapshot. */
  snapshot: snapshotStateSchema
})
export type BotProfile = z.infer<typeof botProfileSchema>

/** The two pictures of a profile: the image beside the name, and the cover over the card and the page (task 25.2). */
export const BOT_IMAGE_SLOT = { Image: 'image', Cover: 'cover' } as const
export type BotImageSlot = (typeof BOT_IMAGE_SLOT)[keyof typeof BOT_IMAGE_SLOT]
export const botImageSlotSchema = z.enum(Object.values(BOT_IMAGE_SLOT))

/** The tags that other public bots use, the most used first: what the settings of a bot suggest (task 25.2). */
export const tagSuggestionsSchema = z.object({ tags: z.array(z.string()) })
export type TagSuggestions = z.infer<typeof tagSuggestionsSchema>

/** A change of the profile; the images are changed by their own routes (task 25.2). */
export const updateBotProfileSchema = z
  .strictObject({
    published: z.boolean().optional(),
    anonymous: z.boolean().optional(),
    description: z.string().trim().max(MAX_PROFILE_DESCRIPTION_LENGTH).optional(),
    /** A colour of the list, or none to take the colour away. */
    coverColor: coverColor.nullable().optional(),
    /** Hide the history of runs from the public page; it holds at once and needs no update of the snapshot (I-199). */
    hideRuns: z.boolean().optional(),
    /** Let the public snapshot follow the sources that the bot's runs find (I-203); switching it on updates the snapshot at once when only automatic changes wait. */
    autoUpdate: z.boolean().optional(),
    /** The Telegram channels shown on the public page, the whole set that is on (I-243); a change is one that the public sees, so it reaches them with the next update. */
    channels: publicChannelsInputSchema.optional()
  })
  .refine((change) => Object.keys(change).length > 0, 'Change at least one value')
export type UpdateBotProfile = z.infer<typeof updateBotProfileSchema>

/** The author of a public bot: the name and the avatar of the account, and nothing else of it. */
export const publicAuthorSchema = z.object({ name: z.string(), avatar: z.string().nullable() })
export type PublicAuthor = z.infer<typeof publicAuthorSchema>

/** A destination's template without the destination: the lines of a post and no address of where it goes. Shown as the author typed it (I-193). */
export const publicTemplateSchema = postTemplateSchema
export type PublicTemplate = z.infer<typeof publicTemplateSchema>

/** A secret that the bot's requests use, with the hosts that its value goes to; a copy tells these before it asks for the value (I-193). */
export const publicSecretSchema = z.object({ name: z.string(), hosts: z.array(z.string()) })
export type PublicSecret = z.infer<typeof publicSecretSchema>

/**
 * The settings of a bot that may be shown to everyone, and that a copy is made of (the snapshot's, I-199 and I-193): every setting of the published
 * snapshot as it was typed, the data requests with their addresses, queries, headers and bodies, the names of the secrets they use and never a value, and
 * every source of the bot but the private ones. A key that is not here is not shown, and the test of the fields fails until a new one is put among the shown or the hidden.
 */
export const publicSettingsSchema = z.object({
  /** What the bot gathers, in the owner's words. */
  gathers: z.string(),
  topics: snapshotSettingsSchema.shape.topics,
  include: snapshotSettingsSchema.shape.include,
  exclude: snapshotSettingsSchema.shape.exclude,
  languageNotes: snapshotSettingsSchema.shape.languageNotes,
  schedule: z.object({ times: z.array(z.string()), timeZone: z.string() }),
  lookBackHours: snapshotSettingsSchema.shape.lookBackHours,
  itemLimit: snapshotSettingsSchema.shape.itemLimit,
  retention: snapshotSettingsSchema.shape.retention,
  /** The network and the template of each destination, in their order; never a channel. */
  templates: snapshotSettingsSchema.shape.templates,
  /** The sources the bot searches: its own, less the feeds that its user keeps private. */
  searchSources: snapshotSettingsSchema.shape.sources,
  /** The secrets by name, with the hosts that each is sent to. */
  secrets: z.array(publicSecretSchema),
  /**
   * The sources of the bot's set in the library of sources that its user did not mark private on this bot (I-201), approved by an admin or not; `name` is the
   * approved name, and the site of its address for a source no admin approved. `found` is a site that the bot's runs found.
   */
  sources: z.array(
    z.object({ kind: z.enum(Object.values(LIBRARY_KIND)), address: z.string(), name: z.string(), found: z.boolean() })
  )
})
export type PublicSettings = z.infer<typeof publicSettingsSchema>

/** A public bot as everyone reads it: no key, no channel, no email, no id of its owner. */
export const publicBotSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  tags: z.array(z.string()),
  /** The description of the public profile. */
  description: z.string(),
  language: z.enum(Object.values(BOT_LANGUAGE)),
  /** The paths of the pictures, none for a bot that has none. */
  image: z.string().nullable(),
  coverImage: z.string().nullable(),
  coverColor: coverColor.nullable(),
  publishedAt: z.iso.datetime(),
  /** The day of the newest finished run of the bot that its schedule or its user started (never a preview or a test); none before the first. */
  lastRunAt: z.iso.datetime().nullable(),
  /** None for a bot published anonymously: nothing tells who made it, nor that two bots have one author. */
  author: publicAuthorSchema.nullable(),
  likes: z.number().int().nonnegative(),
  promoted: z.boolean(),
  /** The Telegram channels that the owner chose to show, each with its button (I-243); no other channel of the bot is here. */
  channels: z.array(publicChannelSchema),
  settings: publicSettingsSchema
})
export type PublicBot = z.infer<typeof publicBotSchema>

/**
 * A run of a public bot that published a post, as everyone reads it (task 25.4). Never a preview, a test, a post that waits for review or was discarded
 * or taken down, and nothing of a channel: no name, no id, no link. The run's moment is told as a day only, as the day of the publishing is.
 */
export const publicRunSchema = z.object({
  /** The day of the run, at its start in UTC. */
  day: z.iso.datetime(),
  /** How many items the run's search found, and how many of them the post tells of. */
  found: z.number().int().nonnegative(),
  taken: z.number().int().nonnegative(),
  /** The messages of the post that a channel got, in Telegram's HTML cleaned to what the page may show: the formatting, and links to web pages only. */
  post: z.array(z.string()),
  /** The run was made with the settings of an earlier snapshot, not with those that the page shows (I-199). */
  earlier: z.boolean()
})
export type PublicRun = z.infer<typeof publicRunSchema>

/**
 * The last few runs of a public bot that published a post, the newest first: only those made with settings that were published (I-199). When the
 * author hides the history, there are none and `hidden` says why.
 */
export const publicBotRunsSchema = z.object({ runs: z.array(publicRunSchema), hidden: z.boolean() })
export type PublicBotRuns = z.infer<typeof publicBotRunsSchema>

/** How many bots one question of the likes may name: a page of the library holds this many cards. */
export const MAX_LIKE_QUESTION = 24

/** What a signed-in user's press of the thumb answers (task 25.5): whether the bot is liked by them now, and its likes as everyone reads them. */
export const botLikeSchema = z.object({
  liked: z.boolean(),
  /** The likes of the bot as its page shows them: the likes of its owner count for nothing. */
  likes: z.number().int().nonnegative()
})
export type BotLike = z.infer<typeof botLikeSchema>

/** The bots whose likes a signed-in user asks about, at most a page of cards. */
export const myLikesQuestionSchema = z.strictObject({
  botIds: z.array(z.uuid()).min(1).max(MAX_LIKE_QUESTION)
})
export type MyLikesQuestion = z.infer<typeof myLikesQuestionSchema>

/**
 * Which of the asked bots the signed-in user liked, and which are their own (whose like does not count, so none is made). A bot that is not public,
 * or does not exist, is in neither list: it is not told apart.
 */
export const myLikesSchema = z.object({
  liked: z.array(z.uuid()),
  own: z.array(z.uuid())
})
export type MyLikes = z.infer<typeof myLikesSchema>

/** The limits of the plan that a copy of a public bot may pass (I-193): the number of the user's bots, and the topics, the fixed items and the retention of one bot. */
export const COPY_LIMIT = {
  Bots: 'bots',
  TopicsPerBot: 'topicsPerBot',
  FixedItemsPerBot: 'fixedItemsPerBot',
  RetentionDays: 'retentionDays'
} as const
export type CopyLimit = (typeof COPY_LIMIT)[keyof typeof COPY_LIMIT]

/**
 * What a signed-in user is told before they copy a public bot (task 25.6): whether the copy fits the limits of their plan, and which limit it would
 * pass, so that nothing is made that the plan then refuses.
 */
export const copyCheckSchema = z.object({
  /** The name the copy would have. */
  name: z.string(),
  /** The bot is the user's own: the cabinet copies it, and the public page offers no copy of it. */
  own: z.boolean(),
  fits: z.boolean(),
  /** Each limit the copy would pass, with what the copy needs and what the plan allows. */
  breaches: z.array(
    z.object({ limit: z.enum(Object.values(COPY_LIMIT)), needed: z.number().int(), allowed: limitSchema })
  ),
  /** The secrets the copy needs, by name, with the hosts that their values would go to; the copy holds no value and fills none in (I-193). */
  secrets: z.array(publicSecretSchema)
})
export type CopyCheck = z.infer<typeof copyCheckSchema>

/** The press that copies a public bot: its `id` is the new bot's, made by the page once for the button, so that two presses of it make one copy. */
export const copyPublicBotSchema = z.strictObject({ id: z.uuid().optional() })
export type CopyPublicBot = z.infer<typeof copyPublicBotSchema>

/** The copy that was made: the user's own new bot, which starts paused. */
export const copiedBotSchema = z.object({ botId: z.uuid() })
export type CopiedBot = z.infer<typeof copiedBotSchema>
