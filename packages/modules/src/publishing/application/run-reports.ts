import {
  type BotConfiguration,
  DESTINATION_MODE,
  type KeptCandidate,
  NETWORK,
  READERS_NOT_SENT,
  SOURCE_KIND,
  type RunPost,
  type ReviewBlock,
  type RunProblems,
  type RunReaders,
  type TopicBreakdown,
  WIDER_SOURCE_ID
} from '@quaerentor/contracts'
import {
  type PostBlock,
  PostBlockKind,
  publishes,
  REVIEW_STATE,
  RUN_TRIGGER,
  secretCleaner,
  STAGE,
  STAGE_STATE
} from '@quaerentor/kernel'
import type { BotOwner, Bots } from '../../bots/index.js'
import {
  breakdownOf,
  type CandidatePlacement,
  type JudgedCandidateRecord,
  KEPT_FATES,
  type Runs,
  type StoredRun,
  type TopicCounts
} from '../../runs/index.js'
import { isFixedItemGroup, type WrittenPost, type Writings } from '../../writing/index.js'
import { DELIVERY_STATE, type DeliveryMessage } from '../domain/delivery.js'
import { reviewMessages } from './post-reviews.js'
import type { Delivery, DeliveryRepository, ReaderDeliveryRepository } from './delivery-repository.js'

/** The token of `RunReports` among the providers. */
export const RUN_REPORTS = Symbol('RunReports')

/** A run with what its user is shown of it: the breakdown of its candidates and its post in each destination. */
export interface RunReport {
  readonly run: StoredRun
  readonly topics: TopicBreakdown[]
  readonly kept: KeptCandidate[]
  readonly posts: RunPost[]
  readonly problems: RunProblems
}

/** What a bot's owner sees of one run (the product's bots, The runs): the breakdown and the posts, by the configuration the run took. */
export class RunReports {
  constructor(
    private readonly runs: Runs,
    private readonly bots: Bots,
    private readonly writings: Writings,
    private readonly deliveries: DeliveryRepository,
    private readonly readerRows?: ReaderDeliveryRepository
  ) {}

  /**
   * A run of the user's bot; nothing when the bot or the run is not theirs. A post that waits for review comes with its blocks, which only its
   * user may change: an admin's report asks `forUser` false and gets none (task 24.1).
   */
  async of(owner: BotOwner, botId: string, runId: string, forUser = true): Promise<RunReport | null> {
    const run = await this.runs.ofBot(owner, botId, runId)
    if (run === null) return null
    const [configuration, candidates, written, delivered, leftOut] = await Promise.all([
      // A post written again is by a later version of the bot
      this.bots.configurationOf(run.botId, run.stages[STAGE.Publishing].postVersion ?? run.botVersion),
      this.runs.candidatesOf(run.id),
      this.writings.postsOf(run.id),
      this.deliveries.ofRun(run.id),
      this.writings.leftOutOf(run.id)
    ])
    const names = topicNames(configuration)
    return {
      run,
      topics: breakdownOf(candidates).map((topic) => shownTopic(topic, names)),
      kept: candidates.filter(({ fate }) => KEPT_FATES.includes(fate)).map((candidate) => shownKept(candidate, names)),
      posts: postsOf(
        configuration,
        written,
        delivered,
        forUser && run.review?.state === REVIEW_STATE.Waiting,
        await this.digestName(run, configuration)
      ),
      problems: { ...problemsOf(run, configuration, leftOut), ...(await this.readersOf(run.id)) }
    }
  }

  /** What came of the run's post for the bot's readers, as counts alone, or nothing for a run that had none and was held by no rule. */
  private async readersOf(runId: string): Promise<{ readers: RunReaders } | Record<string, never>> {
    if (this.readerRows === undefined) return {}
    const [rows, sending] = await Promise.all([this.readerRows.ofRun(runId), this.readerRows.stateOf(runId)])
    if (rows.length === 0 && sending?.held === undefined) return {}
    const reached = rows.filter(({ state }) => state === DELIVERY_STATE.Delivered || state === DELIVERY_STATE.Deleted)
    const held = sending?.held
    return {
      readers: {
        total: rows.length,
        reached: reached.length,
        ...(held !== undefined && { held: held in HELD ? HELD[held] : READERS_NOT_SENT.Other })
      }
    }
  }

  /** The name of the run's bot, which a digest's post starts with, when it has a digest and its post has not been sent yet. */
  private async digestName(run: StoredRun, configuration: BotConfiguration | null): Promise<string | undefined> {
    if (!configuration?.destinations.some(({ network }) => network === NETWORK.Digest)) return undefined
    // A name that cannot be read leaves the post without it
    return this.bots.nameOf(run.userId, run.botId).catch(() => undefined)
  }
}

/** The reasons that the rule gives, by the words the store keeps them in; any other reason of the digest is `other`. */
const HELD: Record<string, RunReaders['held']> = {
  'no-permission': READERS_NOT_SENT.NoPermission
}

/** What the run went without, from what its stages recorded; every reason cleaned once more of what has the form of a secret. */
function problemsOf(
  run: StoredRun,
  configuration: BotConfiguration | null,
  leftOut: readonly { readonly itemId: string; readonly reason: string }[]
): RunProblems {
  const { stages } = run
  const clean = secretCleaner()
  const items = configuration?.topics.flatMap(({ fixedItems }) => fixedItems) ?? []
  return {
    ...(searchedWithoutWeb(run, configuration) && { webLeftOut: true as const }),
    ...((stages[STAGE.Search].leftOutOfRussia ?? 0) > 0 && { leftOutOfRussia: stages[STAGE.Search].leftOutOfRussia }),
    failedSources: (stages[STAGE.Search].failedSources ?? []).map(({ sourceId, reason }) => ({
      source: sourceId,
      reason: clean(reason)
    })),
    searchesLeftOut: (stages[STAGE.Search].outside ?? [])
      .filter(({ leftOut }) => leftOut > 0)
      .map(({ sourceId, leftOut, reason }) => ({ source: sourceId, count: leftOut, reason: clean(reason) })),
    leftOutItems: leftOut.map(({ itemId, reason }) => ({
      item: items.find(({ id }) => id === itemId)?.text ?? itemId,
      reason: clean(reason)
    })),
    footerFallbacks: (stages[STAGE.Writing].footerFallbacks ?? []).map(({ destinationId, reason }) => ({
      channel: configuration?.destinations.find(({ id }) => id === destinationId)?.channel ?? destinationId,
      reason: clean(reason)
    })),
    channelsLeftOut: channelsLeftOutOf(run, configuration)
  }
}

/** The channels that a run which publishes for good did not write for, since they were a test or off when it started (task 21.14). */
function channelsLeftOutOf(run: StoredRun, configuration: BotConfiguration | null): RunProblems['channelsLeftOut'] {
  if (!publishes(run.trigger)) return []
  return (configuration?.destinations ?? []).flatMap(({ channel, mode }) =>
    mode === DESTINATION_MODE.Live ? [] : [{ channel, mode }]
  )
}

/** Whether a test run searched and, not counted as a wider run, asked nothing of the bot's own sources of Tavily (I-141). */
const searchedWithoutWeb = (run: StoredRun, configuration: BotConfiguration | null): boolean =>
  run.trigger === RUN_TRIGGER.Test &&
  run.wider !== true &&
  // A search that had no other source failed, and says why too
  (run.stages[STAGE.Search].state === STAGE_STATE.Done || run.stages[STAGE.Search].state === STAGE_STATE.Failed) &&
  (configuration?.sources.sources.some(({ enabled, kind }) => enabled && kind === SOURCE_KIND.Tavily) ?? false)

type TopicNames = (placement: CandidatePlacement) => string

/** The name of a topic or of its part, or its id when the configuration has none of that id. */
function topicNames(configuration: BotConfiguration | null): TopicNames {
  return ({ topicId, partId }) => {
    const topic = configuration?.topics.find(({ id }) => id === topicId)
    const name = topic?.name ?? topicId
    if (partId === undefined) return name
    return `${name}: ${topic?.parts.find(({ id }) => id === partId)?.name ?? partId}`
  }
}

function shownTopic({ byGroup, bySource, ...topic }: TopicCounts, names: TopicNames): TopicBreakdown {
  const groups = new Map<string | undefined, number>()
  for (const [group, count] of byGroup) {
    // The groups of the fixed items are named by their ids, which tell the user nothing: they are shown as one
    const name = isFixedItemGroup(group) ? undefined : group
    groups.set(name, (groups.get(name) ?? 0) + count)
  }
  return {
    ...topic,
    name: names(topic),
    byGroup: [...groups].map(([group, count]) => ({ ...(group !== undefined && { group }), count })),
    bySource: [...bySource].map(([source, count]) => ({ source, count }))
  }
}

function shownKept(candidate: JudgedCandidateRecord, names: TopicNames): KeptCandidate {
  const { title, link, source, publishedAt, fate, keptIn, importance, foundBy } = candidate
  return {
    title,
    link,
    source,
    publishedAt: publishedAt.toISOString(),
    fate,
    ...(keptIn !== undefined && { topic: names(keptIn) }),
    ...(importance !== undefined && { importance }),
    ...(foundBy.length > 0 && foundBy.every((id) => id === WIDER_SOURCE_ID) && { widerOnly: true as const })
  }
}

/**
 * The run's post in each destination: what its delivery records, or, for a post written but not sent yet (or never, for a run that failed
 * at the publishing), the messages it would be sent as.
 */
function postsOf(
  configuration: BotConfiguration | null,
  written: readonly WrittenPost[],
  delivered: readonly Delivery[],
  waiting: boolean,
  digestName?: string
): RunPost[] {
  return written.map((post) => {
    const delivery = delivered.find(({ destinationId }) => destinationId === post.destinationId)
    const channel = configuration?.destinations.find(({ id }) => id === post.destinationId)?.channel
    // A post that the retention emptied (a preview's, a test run's, a channel test's) has no text to show, even where a delivery recorded
    // its messages; a published post keeps its messages
    const deletedAt = delivery?.deletedAt ?? post.deletedAt
    return {
      destinationId: post.destinationId,
      channel: delivery?.chat ?? channel ?? post.destinationId,
      state: delivery?.state ?? DELIVERY_STATE.Pending,
      ...(delivery?.error !== undefined && { error: delivery.error }),
      messages: (post.deletedAt !== undefined
        ? []
        : (delivery?.messages ??
          reviewMessages(post.blocks, post.media, isDigest(configuration, post.destinationId) ? digestName : undefined))
      ).map(shownMessage),
      ...(delivery?.deliveredAt !== undefined && { deliveredAt: delivery.deliveredAt.toISOString() }),
      ...(deletedAt !== undefined && { deletedAt: deletedAt.toISOString() }),
      // A post that waits for review is shown with its blocks, which its user may change
      ...(waiting && { blocks: post.blocks.map(shownBlock) })
    }
  })
}

const isDigest = (configuration: BotConfiguration | null, destinationId: string): boolean =>
  configuration?.destinations.some(({ id, network }) => id === destinationId && network === NETWORK.Digest) ?? false

const shownBlock = (block: PostBlock): ReviewBlock =>
  block.kind === PostBlockKind.Lines
    ? { kind: 'lines', lines: [...block.lines] }
    : { kind: 'quote', heading: block.heading, lines: [...block.lines] }

const shownMessage = ({ kind, body, id, unknown }: DeliveryMessage): RunPost['messages'][number] => ({
  kind,
  body,
  sent: id !== undefined,
  unknown: unknown === true
})
