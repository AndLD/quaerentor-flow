import { DESTINATION_MODE, NETWORK, type PublishReview, type ReviewPreview } from '@quaerentor/contracts'
import { type Clock, failed, type PostBlock, type Result, REVIEW_STATE, STAGE, succeeded } from '@quaerentor/kernel'
import type { BotOwner, Bots } from '../../bots/index.js'
import type { ReviewEdit, Runs, StoredRun } from '../../runs/index.js'
import type { PostMedia, WrittenPost, Writings } from '../../writing/index.js'
import { type DeliveryMessage, messagesOf } from '../domain/delivery.js'
import { reviewedPost } from '../domain/reviewed-post.js'
import { nameBlock } from './digest-delivery.js'

/** The token of `PostReviews` among the providers. */
export const POST_REVIEWS = Symbol('PostReviews')

/** Why a waiting post was not published or discarded. */
export const REVIEW_FAILURE = {
  /** The bot or the run is not the user's, or the run's post never waited for review. */
  NotFound: 'not-found',
  /** The post was published, discarded or expired first: nothing changes. */
  Decided: 'decided',
  /** None of the channels the post was built for is live now. */
  NoLiveChannel: 'no-live-channel',
  /** The text the user left cannot be sent as it is. */
  EditRefused: 'edit-refused'
} as const
export type ReviewFailure =
  | {
      readonly kind:
        typeof REVIEW_FAILURE.NotFound | typeof REVIEW_FAILURE.Decided | typeof REVIEW_FAILURE.NoLiveChannel
    }
  | { readonly kind: typeof REVIEW_FAILURE.EditRefused; readonly destinationId: string; readonly reason: string }

/**
 * The API's side of the review before publishing (task 24.1): a user publishes a post that waits, with the text they left of each channel,
 * or discards it. Either is decided once, by one conditional update of the run, however many presses and whoever presses; a published post goes
 * on to the publishing stage as a run does after its writing.
 */
export class PostReviews {
  constructor(
    private readonly runs: Runs,
    private readonly bots: Bots,
    private readonly writings: Writings,
    private readonly clock: Clock
  ) {}

  /** Publishes the post that waits, with the user's text, to the channels that are live now. */
  async publish(
    owner: BotOwner,
    botId: string,
    runId: string,
    { edits }: PublishReview
  ): Promise<Result<StoredRun, ReviewFailure>> {
    const run = await this.waiting(owner, botId, runId)
    if (!run.ok) return run
    const posts = await this.writings.postsOf(runId)
    if (
      !(await this.anyLive(
        run.value,
        posts.map(({ destinationId }) => destinationId)
      ))
    )
      return failed({ kind: REVIEW_FAILURE.NoLiveChannel })
    const checked = editsOf(posts, edits)
    if (!checked.ok) return checked
    const left = checked.value.left
    const decided = await this.runs.decideReview(runId, {
      outcome: 'publish',
      at: this.clock.now(),
      by: owner.id,
      edited: left.length > 0,
      edits: left
    })
    if (decided === null) return failed({ kind: REVIEW_FAILURE.Decided })
    await this.runs.sendStage(decided, STAGE.Publishing)
    return succeeded(decided)
  }

  /**
   * The messages that each channel would get of the post that waits, with the text the user has left so far, checked as a publish checks it;
   * nothing is changed, so a page may ask for it as the user types.
   */
  async preview(
    owner: BotOwner,
    botId: string,
    runId: string,
    { edits }: PublishReview
  ): Promise<Result<ReviewPreview, ReviewFailure>> {
    const run = await this.waiting(owner, botId, runId)
    if (!run.ok) return run
    const posts = await this.writings.postsOf(runId)
    const checked = editsOf(posts, edits)
    if (!checked.ok) return checked
    const configuration = await this.bots.configurationOf(run.value.botId, run.value.botVersion)
    const digests = new Set(
      configuration?.destinations.filter(({ network }) => network === NETWORK.Digest).map(({ id }) => id)
    )
    const name = digests.size === 0 ? undefined : await this.bots.nameOf(run.value.userId, run.value.botId)
    return succeeded({
      posts: posts.map((post) => {
        const blocks = checked.value.blocksOf.get(post.destinationId) ?? post.blocks
        const digestName = digests.has(post.destinationId) ? name : undefined
        return {
          destinationId: post.destinationId,
          messages: reviewMessages(blocks, post.media, digestName).map(({ kind, body }) => ({ kind, body }))
        }
      })
    })
  }

  /** Discards the post that waits: it is in no channel, and its items stay taken. */
  async discard(owner: BotOwner, botId: string, runId: string): Promise<Result<StoredRun, ReviewFailure>> {
    const run = await this.waiting(owner, botId, runId)
    if (!run.ok) return run
    const decided = await this.runs.decideReview(runId, { outcome: 'discard', at: this.clock.now(), by: owner.id })
    return decided === null ? failed({ kind: REVIEW_FAILURE.Decided }) : succeeded(decided)
  }

  /** The run of the user's bot whose post waits; why not otherwise. */
  private async waiting(owner: BotOwner, botId: string, runId: string): Promise<Result<StoredRun, ReviewFailure>> {
    const run = await this.runs.ofBot(owner, botId, runId)
    if (run?.review === undefined) return failed({ kind: REVIEW_FAILURE.NotFound })
    const { state, expiresAt } = run.review
    if (state !== REVIEW_STATE.Waiting || expiresAt <= this.clock.now()) return failed({ kind: REVIEW_FAILURE.Decided })
    return succeeded(run)
  }

  /** Whether any of the destinations the post was built for is live in the bot's settings of now. */
  private async anyLive(run: StoredRun, destinationIds: readonly string[]): Promise<boolean> {
    const newest = await this.bots.newestOf(run.userId, run.botId)
    return (
      newest?.configuration.destinations.some(
        ({ id, mode }) => mode === DESTINATION_MODE.Live && destinationIds.includes(id)
      ) ?? false
    )
  }
}

/** The messages a channel gets of a post: its media, then its text split by the network's limits; a digest's post starts with its bot's name. */
export function reviewMessages(
  blocks: readonly PostBlock[],
  media: PostMedia | undefined,
  digestName?: string
): DeliveryMessage[] {
  return messagesOf(digestName === undefined ? blocks : [nameBlock(digestName), ...blocks], media)
}

/** What the user left of each post, checked: the blocks it would go out with, and those that differ from what was written. */
function editsOf(
  posts: readonly WrittenPost[],
  edits: PublishReview['edits']
): Result<{ blocksOf: Map<string, readonly PostBlock[]>; left: ReviewEdit[] }, ReviewFailure> {
  const blocksOf = new Map<string, readonly PostBlock[]>()
  const left: ReviewEdit[] = []
  for (const { destinationId, blocks } of edits) {
    const post = posts.find((candidate) => candidate.destinationId === destinationId)
    if (post === undefined) return failed({ kind: REVIEW_FAILURE.EditRefused, destinationId, reason: 'no such post' })
    const reviewed = reviewedPost(post.blocks, blocks)
    if ('refused' in reviewed)
      return failed({ kind: REVIEW_FAILURE.EditRefused, destinationId, reason: reviewed.refused })
    blocksOf.set(destinationId, reviewed.blocks)
    if (reviewed.edited) left.push({ destinationId, blocks: reviewed.blocks })
  }
  return succeeded({ blocksOf, left })
}
