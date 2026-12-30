import {
  CANDIDATE_FATE,
  DEFAULT_RUNNER_GROUP,
  DELIVERY_STATE,
  REVIEW_AT_END,
  REVIEW_STATE,
  RUN_STATE,
  RUN_TRIGGER,
  SKIP_REASON,
  STAGE,
  STAGE_STATE,
  stageQueueName,
  type QueueDefinition,
  type RunStage
} from '@quaerentor/kernel/terms'
import { z } from 'zod'
import { DESTINATION_MODE } from '../bots/configuration-terms.js'
import { PREVIEW_MESSAGE_KIND } from '../bots/post-preview.js'

const stageSchema = z.object({
  state: z.enum(STAGE_STATE),
  /** The tries of the stage so far. */
  attempts: z.number().int(),
  error: z.string().optional(),
  startedAt: z.iso.datetime().optional(),
  finishedAt: z.iso.datetime().optional(),
  /** A test run waits for the model to answer again. */
  busy: z.boolean().optional()
})

/**
 * Where a run's post stands in its review (task 24.1): until when it waits, or who decided and whether the text was changed. It carries the
 * rules the post was written under (task 24.4), which later changes of the bot's settings do not touch.
 */
export const reviewSchema = z.object({
  state: z.enum(REVIEW_STATE),
  /** When the post expires; none for a post written with no expiry. */
  expiresAt: z.iso.datetime().optional(),
  /** The hours the post waits, or after which its user is reminded once when it has no expiry. */
  waitHours: z.number().int(),
  /** What is done with the post at the end of its wait. */
  atEnd: z.enum(REVIEW_AT_END),
  /** Whether the items of the post are freed when it is dropped. */
  freeItems: z.boolean(),
  /** The items of the post were freed, so that a later run may take them again. */
  itemsFreed: z.boolean(),
  /** When a post with no expiry was reminded of; none before. */
  remindedAt: z.iso.datetime().optional(),
  /** When it was published or discarded, or expired. */
  decidedAt: z.iso.datetime().optional(),
  /** The user who published or discarded it; none for a post that waits, expired, or was published at the end of its wait. */
  decidedBy: z.uuid().optional(),
  /** The post was published by itself at the end of its wait, not by a person. */
  byWait: z.boolean(),
  /** The user changed the text before publishing it. */
  edited: z.boolean()
})
export type Review = z.infer<typeof reviewSchema>

/** A run as the API answers it, with each stage's state and error (the product's bots, The runs). */
export const runSchema = z.object({
  id: z.uuid(),
  botId: z.uuid(),
  trigger: z.enum(RUN_TRIGGER),
  /** Present when an admin asked for the run in the admin area. */
  byAdmin: z.literal(true).optional(),
  /** A test run that searched the web too, beside the bot's own sources. */
  wider: z.literal(true).optional(),
  state: z.enum(RUN_STATE),
  /** A post of the run reached a channel, which the service sent: set in a bot's list of runs, never for a run imported from 0.1.1 (I-159). */
  delivered: z.literal(true).optional(),
  /** The version of the bot's configuration that the run took at its start. */
  botVersion: z.number().int(),
  /** The run took the draft of the bot's settings and not the live ones: its settings are kept as it ran with them (task 21.15). */
  draft: z.literal(true).optional(),
  skipReason: z.enum(SKIP_REASON).optional(),
  /** The publication times the run looks at: from the end of the last finished run's window, at most the look-back limit. */
  timeWindow: z.object({ from: z.iso.datetime(), to: z.iso.datetime() }).optional(),
  stages: z.object({ search: stageSchema, writing: stageSchema, publishing: stageSchema }),
  /** Present for a run whose post waited for review. */
  review: reviewSchema.optional(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime()
})

export const runListSchema = z.object({ runs: z.array(runSchema) })

const count = z.number().int()

/** What became of the candidates that the searches of one topic (or one of its parts) found in a run. */
export const topicBreakdownSchema = z.object({
  topicId: z.string(),
  partId: z.string().optional(),
  /** The name the run's configuration gave the topic, with the part's after it. */
  name: z.string(),
  found: count,
  sameLinks: count,
  outOfScope: count,
  excluded: count,
  /** The selection's answer gave no judgement of them. */
  unjudged: count,
  /** Kept by the selection: the same events and the taken ones among them. */
  kept: count,
  sameEvents: count,
  taken: count,
  /** How many of the excluded ones each excluding group dropped; no group for those a fixed item of the post already shows. */
  byGroup: z.array(z.object({ group: z.string().optional(), count })),
  /** How many candidates each source found; one that two sources found counts for both. */
  bySource: z.array(z.object({ source: z.string(), count }))
})

/** A candidate that the selection kept, with where the model put it and how important it held it. */
export const keptCandidateSchema = z.object({
  title: z.string(),
  link: z.string(),
  source: z.string(),
  publishedAt: z.iso.datetime(),
  fate: z.enum(CANDIDATE_FATE),
  /** The name of the topic the model put it in. */
  topic: z.string().optional(),
  /** None for a run recorded before the importance was kept. */
  importance: count.optional(),
  /** Found by the wider search of a test run alone, and by none of the bot's own sources. */
  widerOnly: z.literal(true).optional()
})

/** The most characters of a line of a post that the service reads from a user; Telegram's own limits are checked after. */
const MAX_REVIEW_LINE = 8000
const MAX_REVIEW_LINES = 500
const MAX_REVIEW_BLOCKS = 100

const reviewLines = z.array(z.string().max(MAX_REVIEW_LINE)).max(MAX_REVIEW_LINES)

/**
 * A block of a waiting post as its user reads and changes it (task 24.1): lines in Telegram's HTML, which a topic keeps in one collapsed
 * quote under its heading. The lines are whole texts, with no line break inside.
 */
export const postBlockSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('lines'), lines: reviewLines }),
  z.strictObject({ kind: z.literal('quote'), heading: z.string().max(MAX_REVIEW_LINE), lines: reviewLines })
])
export type ReviewBlock = z.infer<typeof postBlockSchema>

/** A run's post in one destination: where it stands, and the messages of it that the channel gets. */
export const runPostSchema = z.object({
  destinationId: z.string(),
  channel: z.string(),
  state: z.enum(DELIVERY_STATE),
  error: z.string().optional(),
  messages: z.array(
    z.object({
      kind: z.enum(PREVIEW_MESSAGE_KIND),
      body: z.string(),
      sent: z.boolean(),
      /** It got no answer in time: it may have gone out, and is never sent again. */
      unknown: z.boolean()
    })
  ),
  deliveredAt: z.iso.datetime().optional(),
  deletedAt: z.iso.datetime().optional(),
  /** The blocks of a post that waits for review, which its user may change; none for any other post. */
  blocks: z.array(postBlockSchema).max(MAX_REVIEW_BLOCKS).optional()
})

/** Why the post of a run went to none of the bot's readers (task 27.2): `no-permission` is the rule's, `other` is the digest's own reasons. */
export const READERS_NOT_SENT = { NoPermission: 'no-permission', Other: 'other' } as const

/**
 * What came of a run's post for the bot's readers, as counts alone: no reader is named to whoever reads the run's page, a guest of the bot
 * included (task 27.2).
 */
export const runReadersSchema = z.object({
  /** The readers the post was taken for, when the sending began. */
  total: z.number().int().nonnegative(),
  /** The readers who have the whole post. */
  reached: z.number().int().nonnegative(),
  /** Why nothing goes to them now, where the sending is held back. */
  held: z.enum(READERS_NOT_SENT).optional()
})
export type RunReaders = z.infer<typeof runReadersSchema>

/** What a run went without, and why: its post has less in it than the bot names. No reason holds a secret. */
export const runProblemsSchema = z.object({
  /** The readers the post went to, and why not where it did not (task 27.2); none for a run that had no readers. */
  readers: runReadersSchema.optional(),
  /** A test run of a bot with Tavily among its sources asked it nothing: no test run that searches the web was left for it (I-141). */
  webLeftOut: z.literal(true).optional(),
  /** How many links the option "Leave out media from Russia" kept out of the search; absent when it left none (I-94). */
  leftOutOfRussia: z.number().int().positive().optional(),
  /** The sources of the search that failed in the run. */
  failedSources: z.array(z.object({ source: z.string(), reason: z.string() })),
  /** The sources whose searches were left out after all their tries, with how many and why the last was: the source itself did not end (28.2). */
  searchesLeftOut: z.array(z.object({ source: z.string(), count: z.number().int().positive(), reason: z.string() })),
  /** The fixed items left out of the post, each by its text as the bot names it. */
  leftOutItems: z.array(z.object({ item: z.string(), reason: z.string() })),
  /** The channels whose footer line shows its fallback in place of the model's text. */
  footerFallbacks: z.array(z.object({ channel: z.string(), reason: z.string() })),
  /** The channels of the run's bot that got no post of it because they were not live then (task 21.14): a test channel or one that was off. */
  channelsLeftOut: z.array(
    z.object({ channel: z.string(), mode: z.enum([DESTINATION_MODE.Test, DESTINATION_MODE.Off]) })
  )
})

export type RunProblems = z.infer<typeof runProblemsSchema>

/** A run with its breakdown and its posts. */
export const runDetailSchema = z.object({
  run: runSchema,
  topics: z.array(topicBreakdownSchema),
  kept: z.array(keptCandidateSchema),
  posts: z.array(runPostSchema),
  problems: runProblemsSchema
})

export type TopicBreakdown = z.infer<typeof topicBreakdownSchema>
export type KeptCandidate = z.infer<typeof keptCandidateSchema>
export type RunPost = z.infer<typeof runPostSchema>
export type RunDetail = z.infer<typeof runDetailSchema>

export type Run = z.infer<typeof runSchema>
export type RunList = z.infer<typeof runListSchema>

/** A job of a group's `runs` queue: start a bot's run (a schedule's tick). */
export const runJobSchema = z.object({ botId: z.uuid(), trigger: z.enum(RUN_TRIGGER) })
export type RunJob = z.infer<typeof runJobSchema>

/** What a job of the publishing queue does with a run's posts: publish them (the stage), send again what did not go out, take them down, or clear the run. */
export const PUBLISHING_ACTION = {
  Publish: 'publish',
  Resend: 'resend',
  TakeDown: 'take-down',
  /** An admin's clearing of the run: its messages come down, then the run and all it left are deleted. */
  Clear: 'clear',
  /** The service's own sending of the rest of a post that reached a channel only in part, some minutes after the run sent it. */
  SendRest: 'send-rest'
} as const
export type PublishingAction = (typeof PUBLISHING_ACTION)[keyof typeof PUBLISHING_ACTION]

/** A job of a stage's queue: move one run through that stage; a job of the publishing queue may name another action on its posts. */
export const stageJobSchema = z.object({
  runId: z.uuid(),
  action: z.enum(PUBLISHING_ACTION).optional(),
  /** Which of the later sendings of the rest the job is, from 0. */
  later: z.int().nonnegative().optional(),
  /** Who asked for the clearing, the resend or the take-down: its outcome is told to them, and the clearing's log line names them. */
  askedBy: z.uuid().optional()
})
export type StageJob = z.infer<typeof stageJobSchema>

/** The queue of the starts of the runs of a runner group (record 0004). */
export const runsQueue = (group: string = DEFAULT_RUNNER_GROUP): QueueDefinition<RunJob> => ({
  name: stageQueueName(STAGE.Runs, group),
  parse: (value) => runJobSchema.parse(value)
})

/** The queue of a stage of the runs of a runner group (record 0004). */
export const stageQueue = (stage: RunStage, group: string = DEFAULT_RUNNER_GROUP): QueueDefinition<StageJob> => ({
  name: stageQueueName(stage, group),
  parse: (value) => stageJobSchema.parse(value)
})

/** The service's own repeated work (record 0004): the retention's pass, the end of the waiting posts, the pruning of what the sign-up leaves (I-153), and the start of a scheduled maintenance (14.6). */
export const MAINTENANCE_TASK = {
  Retention: 'retention',
  ExpireReviews: 'expire-reviews',
  PruneSignUps: 'prune-sign-ups',
  /** The minute's look at a scheduled maintenance, which tells the users when it starts (task 14.6) */
  MaintenanceWindow: 'maintenance-window'
} as const

export const maintenanceJobSchema = z.object({ task: z.enum(MAINTENANCE_TASK) })
export type MaintenanceJob = z.infer<typeof maintenanceJobSchema>

/** The queue of the service's own repeated work, which every runner consumes. */
export const maintenanceQueue: QueueDefinition<MaintenanceJob> = {
  name: 'maintenance',
  parse: (value) => maintenanceJobSchema.parse(value)
}

/** What a user publishes of a waiting post: the blocks they changed, for each destination; a destination left out goes out as it was built. */
export const publishReviewSchema = z.strictObject({
  edits: z
    .array(
      z.strictObject({ destinationId: z.string().min(1), blocks: z.array(postBlockSchema).max(MAX_REVIEW_BLOCKS) })
    )
    .max(20)
    .default([])
})
export type PublishReview = z.infer<typeof publishReviewSchema>

/** The messages that each channel would get of a waiting post with the text a user has left so far: what the preview shows and the count of messages. */
export const reviewPreviewSchema = z.object({
  posts: z.array(
    z.object({
      destinationId: z.string(),
      messages: z.array(z.object({ kind: z.enum(PREVIEW_MESSAGE_KIND), body: z.string() }))
    })
  )
})
export type ReviewPreview = z.infer<typeof reviewPreviewSchema>

export const queuedSchema = z.object({ queued: z.literal(true) })
