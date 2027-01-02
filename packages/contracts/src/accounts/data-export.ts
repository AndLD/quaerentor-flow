import { z } from 'zod'
import { UNLIMITED } from '@quaerentor/kernel/terms'
import { acceptedLegalSchema } from '../legal/legal.js'
import { reportAuthorSchema, reportKindSchema, reportStatusSchema } from '../support/reports.js'

// The export of a user's data (task 12.18): one JSON file, made when it is asked for and kept nowhere. It holds what the user made and
// what the service made for them; the ways to sign in are the identity provider's and are left out, and a key or a token is never in it,
// only whose it is, its hint and its date.

/** The version of the file's shape; a new one when a field changes its meaning or is added. */
export const DATA_EXPORT_FORMAT = 3

const time = z.iso.datetime()

/** A value the service stored as JSON, which the export gives as it is stored: its shape is that of the module that wrote it. */
const stored = z.unknown()

/** A secret of the user, as the export tells of it: where it is used, the hint a page shows, and when it was set. Never the record. */
const secretTraceSchema = z.object({ hint: z.string(), createdAt: time, updatedAt: time })

const runCandidateSchema = z.object({
  position: z.number().int(),
  topicId: z.string(),
  partId: z.string().nullable(),
  query: z.string(),
  title: z.string(),
  link: z.string(),
  source: z.string(),
  summary: z.string(),
  publishedAt: time,
  foundBy: z.array(z.string()),
  fate: z.string(),
  keptTopicId: z.string().nullable(),
  keptPartId: z.string().nullable(),
  importance: z.number().int().nullable(),
  excludedGroup: z.string().nullable()
})

const exportedRunSchema = z.object({
  id: z.uuid(),
  botVersion: z.number().int(),
  trigger: z.string(),
  byAdmin: z.boolean(),
  state: z.string(),
  skipReason: z.string().nullable(),
  timeWindow: z.object({ from: time, to: time }).nullable(),
  stages: stored,
  createdAt: time,
  updatedAt: time,
  candidates: z.array(runCandidateSchema)
})

const itemSchema = z.object({
  id: z.uuid(),
  runId: z.uuid(),
  title: z.string(),
  link: z.string(),
  source: z.string(),
  summary: z.string(),
  publishedAt: time,
  foundBy: z.array(z.string()),
  topicId: z.string(),
  partId: z.string().nullable(),
  importance: z.number(),
  createdAt: time
})

const writtenPostSchema = z.object({
  runId: z.uuid(),
  destinationId: z.string(),
  blocks: stored,
  media: stored,
  generatedText: z.string().nullable(),
  createdAt: time
})

const deliverySchema = z.object({
  runId: z.uuid(),
  destinationId: z.string(),
  chat: z.string(),
  /** The ids of the messages the post became in the chat. */
  messages: stored,
  state: z.string(),
  error: z.string().nullable(),
  deliveredAt: time.nullable(),
  deletedAt: time.nullable(),
  createdAt: time
})

const exportedBotSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  state: z.string(),
  pauseReason: z.string().nullable(),
  version: z.number().int(),
  createdAt: time,
  updatedAt: time,
  /** When the user deleted the bot; the export has deleted bots too. */
  deletedAt: time.nullable(),
  /** Every version of the configuration, the first to the last. */
  versions: z.array(
    z.object({
      version: z.number().int(),
      createdAt: time,
      configuration: stored,
      /** Who made the version (I-202): user, admin or service, and the sources that stand beside the settings and what it changed. */
      author: z.string().optional(),
      sources: z.array(z.object({ kind: z.string(), address: z.string(), private: z.boolean() })).optional(),
      changes: z.array(z.string()).optional()
    })
  ),
  /** The draft of the bot's settings, when it has one (task 21.15); the settings that a test run took from it are among the versions, with a number below 0. */
  draft: z
    .object({
      baseVersion: z.number().int(),
      revision: z.number().int(),
      createdAt: time,
      updatedAt: time,
      configuration: stored
    })
    .optional(),
  /** The destinations whose token is set. */
  destinationTokens: z.array(secretTraceSchema.extend({ destinationId: z.string() })),
  /** The secrets of the bot's data requests. */
  requestSecrets: z.array(secretTraceSchema.extend({ name: z.string() })),
  /** The providers of which the bot has a key of its own (I-188): the hint and the dates, never the key. */
  apiKeys: z.array(secretTraceSchema.extend({ provider: z.string() })),
  runs: z.array(exportedRunSchema),
  items: z.array(itemSchema),
  posts: z.array(writtenPostSchema),
  deliveries: z.array(deliverySchema)
})

/** What the bots library keeps of a bot's public profile (task 25.9): what the user set, and what the admins did that the user is told of. Which rule asked for a review is not here, as no page tells it. */
const exportedBotProfileSchema = z.object({
  botId: z.uuid(),
  published: z.boolean(),
  publishedAt: time.nullable(),
  anonymous: z.boolean(),
  description: z.string(),
  hasImage: z.boolean(),
  hasCoverImage: z.boolean(),
  coverColor: z.string().nullable(),
  blockedAt: time.nullable(),
  blockedReason: z.string().nullable(),
  /** The place among the promoted bots and on the landing page: whether an admin gave one, which everyone sees on the page. */
  promoted: z.boolean(),
  onLandingPage: z.boolean(),
  /** none, waiting, approved or rejected. */
  review: z.string(),
  reviewReason: z.string().nullable(),
  reviewAskedAt: time.nullable(),
  reviewedAt: time.nullable(),
  /** The Telegram channels the user switched on for the public page (I-243), with the link the button leads to; absent in the files made before. */
  channels: z.array(z.object({ destinationId: z.string(), name: z.string(), link: z.string() })).optional(),
  /** The presses of the buttons of the bot's channels for each channel and day, also of a channel that was switched off since; absent while there are none. */
  channelPresses: z
    .array(z.object({ destinationId: z.string(), day: z.string(), presses: z.number().int().nonnegative() }))
    .optional()
})

const raisedSchema = z.union([z.number().int(), z.literal(UNLIMITED)]).nullable()

const limitOverridesSchema = z.object({
  bots: raisedSchema,
  topicsPerBot: raisedSchema,
  runsPer24Hours: raisedSchema,
  fixedItemsPerBot: raisedSchema,
  retentionDays: raisedSchema,
  /** Absent in the files made before task 13.18, which made it a limit of the user. */
  dataRequestTestsPerDay: raisedSchema.optional(),
  /** Absent in the files made before I-227, which made it a limit of the plan. */
  sentenceLength: raisedSchema.optional(),
  /** Absent in the files made before task 22.5, which made it a limit of the plan. */
  guestsPerBot: raisedSchema.optional()
})

/** A notification the user has, as it is kept: its kind, what its event named, and when. */
const exportedNotificationSchema = z.object({
  kind: z.string(),
  params: z.record(z.string(), z.union([z.string(), z.number()])),
  createdAt: time,
  readAt: time.nullable()
})

const earlierExportSchema = z.object({
  format: z.literal(2),
  exportedAt: time,
  profile: z.object({
    id: z.uuid(),
    email: z.string().nullable(),
    name: z.string().nullable(),
    /** Whether the user has an avatar; its picture is not in the file. */
    hasAvatar: z.boolean(),
    language: z.string(),
    timeZone: z.string(),
    /** Whether the onboarding and the tour of the cabinet are behind the user. */
    onboardingDone: z.boolean(),
    tourDone: z.boolean(),
    plan: z.string(),
    access: z.string(),
    createdAt: time,
    /** What an admin raised of the user's limits; none when nothing was. */
    limitOverrides: limitOverridesSchema.nullable()
  }),
  /** The keys of the user's accounts at services (Tavily, Gemini): which, the hint and the dates. */
  apiKeys: z.array(secretTraceSchema.extend({ provider: z.string() })),
  bots: z.array(exportedBotSchema),
  /** The library entries the user added. */
  library: z.array(
    z.object({
      kind: z.string(),
      address: z.string(),
      name: z.string(),
      visibility: z.string(),
      tags: stored,
      createdAt: time
    })
  )
})

export const dataExportSchema = earlierExportSchema.extend({
  format: z.literal(DATA_EXPORT_FORMAT),
  /** The newest last; those older than the age of a notification are deleted already. */
  notifications: z.array(exportedNotificationSchema),
  /** The private chat joined to the service's Telegram bot, when one is. */
  telegramChat: z.object({ chatId: z.string(), name: z.string(), joinedAt: z.iso.datetime() }).optional(),
  /**
   * The user's record as a reader of bots (task 27.6), kept by the Telegram id of the chat they joined: what the service holds of them as a reader, the bots whose
   * posts they get (the id, the name, since when) and the posts sent to them (the run, the bot, whether it arrived, and when), never the messages' ids or a post's text.
   * None for a user whose chat was never a reader's.
   */
  reader: z
    .object({
      telegramId: z.string(),
      nickname: z.string().nullable(),
      name: z.string(),
      language: z.string(),
      phoneLanguage: z.string().nullable(),
      state: z.string(),
      stateAt: time,
      wantsBack: z.boolean(),
      joinedAt: time,
      bots: z.array(z.object({ botId: z.uuid(), botName: z.string().nullable(), addedAt: time })),
      posts: z.array(
        z.object({
          runId: z.uuid(),
          botId: z.uuid(),
          state: z.string(),
          deliveredAt: time.nullable(),
          deletedAt: time.nullable()
        })
      )
    })
    .optional(),
  /** The user's own Telegram bots that the service keeps a token of, by the token's hint only. */
  telegramBots: z
    .array(
      z.object({
        username: z.string(),
        name: z.string(),
        kind: z.string(),
        hint: z.string(),
        createdAt: z.iso.datetime()
      })
    )
    .optional(),
  /** What the user answered before their first test run: whether they live outside the refused countries. */
  testResidence: z.object({ outside: z.boolean(), answeredAt: z.iso.datetime() }).optional(),
  /** Set while the user waits to be told by email that a test is possible. */
  testWait: z.object({ askedAt: z.iso.datetime() }).optional(),
  /** The sentences the user had a bot proposed from, kept for a day. */
  botIdeas: z.array(z.object({ askedAt: z.iso.datetime(), sentence: z.string() })).optional(),
  /**
   * The user's reports to the support (task 18.2), each with its conversation: the user's messages and the admins' answers, which name no admin, and the pictures
   * themselves in base64 (none where the file is gone). The notes that the admins keep of a report on their board (its assignee) are not the user's.
   */
  supportReports: z
    .array(
      z.object({
        id: z.uuid(),
        kind: reportKindSchema,
        status: reportStatusSchema,
        page: z.string(),
        browser: z.string(),
        botId: z.uuid().nullable(),
        runId: z.uuid().nullable(),
        createdAt: z.iso.datetime(),
        updatedAt: z.iso.datetime(),
        closedAt: z.iso.datetime().nullable(),
        messages: z.array(
          z.object({
            author: reportAuthorSchema,
            text: z.string(),
            createdAt: z.iso.datetime(),
            pictures: z.array(z.object({ contentType: z.string(), data: z.string().nullable() }))
          })
        )
      })
    )
    .optional(),
  /** The judgements of the user's topics by the test mode, and whether an admin closed it for them. */
  topicJudgements: z
    .array(
      z.object({
        judgedAt: z.iso.datetime(),
        refused: z.boolean().nullable(),
        kind: z.string().nullable(),
        topic: z.string().nullable(),
        reportedAt: z.iso.datetime().nullable()
      })
    )
    .optional(),
  testModeClosedAt: z.iso.datetime().optional(),
  /** When an admin put the user's bots on the service's keys (task 13.21); none while they are not. */
  serviceKeysSince: z.iso.datetime().optional(),
  /** The steps of the first setup that the user reached, each with the time it was first reached. */
  setupSteps: z.array(z.object({ step: z.string(), reachedAt: z.iso.datetime() })).optional(),
  /** The reminders the service sent to the user's private chat of Telegram (task 21.12): which, and when. */
  setupReminders: z.array(z.object({ kind: z.string(), sentAt: z.iso.datetime() })).optional(),
  /** The versions of the terms of use and the privacy policy the user accepted (task 14.5), the oldest first. */
  legalAcceptances: z.array(acceptedLegalSchema).optional(),
  /** The tags the admins put on the user (task 13.20): their title and colour, and when each was put; they are never shown to the user in the cabinet. */
  userTags: z.array(z.object({ title: z.string(), colour: z.string(), putAt: z.iso.datetime() })).optional(),
  /** The public profiles the user's bots have in the bots library (task 25.9), those never published too; the pictures are not in the file, only whether a bot has them. */
  botProfiles: z.array(exportedBotProfileSchema).optional(),
  /** The bots the user liked (task 25.9): which, and when. The bot's name is not here, since a bot that is no longer public is not the user's to read. */
  botLikes: z.array(z.object({ botId: z.uuid(), likedAt: z.iso.datetime() })).optional(),
  /** The bots the user made as copies of public bots (task 25.9): the copy, which is among the user's own bots, the bot it came from (none once that is gone) and when. */
  botCopies: z
    .array(z.object({ botId: z.uuid(), sourceBotId: z.uuid().nullable(), copiedAt: z.iso.datetime() }))
    .optional(),
  /** Set while an admin has taken the user's right to publish bots to the bots library (task 25.7), with the reason the user was told. */
  publishRightTaken: z.object({ reason: z.string().nullable() }).optional(),
  /**
   * The guests of the user's own bots (task 22.5): which bot, whom by the name they gave or their address masked (never the address), the access, since when, and
   * whether it rests. The invitations that wait are not here: what they hold is the address of a person who may have no account with the service.
   */
  botGuests: z
    .array(
      z.object({
        botId: z.uuid(),
        label: z.string(),
        access: z.string(),
        since: z.iso.datetime(),
        resting: z.boolean()
      })
    )
    .optional(),
  /**
   * The bots of other users that are shared with the user (task 22.5): the bot's id and name, the access and since when, never the settings of the bot, its runs or
   * its posts, which are the owner's.
   */
  sharedWithUser: z
    .array(
      z.object({
        botId: z.uuid(),
        botName: z.string(),
        access: z.string(),
        since: z.iso.datetime(),
        resting: z.boolean()
      })
    )
    .optional(),
  /** What the user made on the bots of others: how many versions they saved and how many runs they started, by bot; the bots they have no access to now too. */
  madeOnOthersBots: z
    .array(z.object({ botId: z.uuid(), versionsSaved: z.number().int(), runsStarted: z.number().int() }))
    .optional(),
  /**
   * The bots the user handed over or was handed (task 22.6): the bot's id, when, which of the two the user was, and what the former owner stayed as. No name or
   * address of the other person, and no name of a bot that is no longer the user's.
   */
  botHandovers: z
    .array(
      z.object({
        botId: z.uuid(),
        at: z.iso.datetime(),
        role: z.enum(['former_owner', 'new_owner']),
        formerOwnerStayedAs: z.enum(['manager', 'editor', 'viewer', 'none'])
      })
    )
    .optional()
})

/** Reads a file of this version or of the earlier one, which had no notifications. */
export const readableDataExportSchema = z.union([
  dataExportSchema,
  earlierExportSchema.extend({ format: z.literal(2) })
])

export type DataExport = z.infer<typeof dataExportSchema>
