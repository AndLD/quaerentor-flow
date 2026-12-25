import { BOT_REVIEW_STATE, type UpdateBotProfile } from '@quaerentor/contracts'
import { SNAPSHOT_STATUS, type BotWithProfile, type ProfileChange } from './bots-library-store.js'
import type { PublicSources } from '../../library/index.js'
import type { BotFacts } from './public-rule.js'
import type { ReviewRules } from './review-rules.js'
import type { SourcesView } from './snapshot-content.js'

export const factsOf = (
  { profile, owner, deleted, snapshots }: BotWithProfile,
  change: UpdateBotProfile = {}
): BotFacts => ({
  published: change.published ?? profile.published,
  deleted,
  blocked: profile.blocked,
  review: profile.review,
  anonymous: change.anonymous ?? profile.anonymous,
  snapshot: snapshots.public !== null,
  owner
})

/** What a bot that is taken out is left with: no review. */
export const TAKEN_OUT_REVIEW = { state: BOT_REVIEW_STATE.None, basis: null, ruleId: null, askedAt: null } as const

/** What an asking does: where the snapshot goes, and what the review of the bot becomes. */
export interface Asking {
  readonly place: typeof SNAPSHOT_STATUS.Public | typeof SNAPSHOT_STATUS.Waiting
  /** What the review of the bot becomes; none when it stays as it is (an update that is public at once). */
  readonly review?: NonNullable<ProfileChange['review']>
}

/**
 * What an asking makes of the snapshots and of the review (task 25.10, I-199): nothing for a save that does not ask. A bot that is switched on, asked
 * for again after a rejection, or updated gets a snapshot, which waits where the review holds for its user now and is public at once where it does
 * not. The first publishing of a bot that has not been public yet has the value of the first publishing; every publishing after that, and every
 * update, the value of the updates. The value is read when the user asks and at no other time. An automatic update (I-203) is asked as an update.
 */
export async function askingFor(
  review: Pick<ReviewRules, 'holdingFor'>,
  userId: string,
  bot: BotWithProfile,
  at: Date,
  asks: boolean
): Promise<Asking | undefined> {
  if (!asks) return undefined
  const { profile, snapshots } = bot
  const holding = await review.holdingFor(userId)
  const update = snapshots.public !== null
  const waits = update || profile.everPublic ? holding.reviewUpdates : holding.review
  const ask = { basis: holding.basis, ruleId: holding.rule?.id ?? null, askedAt: at }
  if (update) {
    // The bot stays what it is (approved or not): only its snapshot, and the ask, change
    return waits
      ? { place: SNAPSHOT_STATUS.Waiting, review: { state: profile.review, ...ask } }
      : { place: SNAPSHOT_STATUS.Public }
  }
  return waits
    ? { place: SNAPSHOT_STATUS.Waiting, review: { state: BOT_REVIEW_STATE.Waiting, ...ask } }
    : { place: SNAPSHOT_STATUS.Public, review: TAKEN_OUT_REVIEW }
}

/** What the library says of a bot's sources: those it shows, and the feeds the bot's user keeps private. */
export async function sourcesViewOf(
  sources: Pick<PublicSources, 'of' | 'privateFeedsOf'>,
  botId: string
): Promise<SourcesView> {
  const [shown, privateFeeds] = await Promise.all([sources.of(botId), sources.privateFeedsOf(botId)])
  return { shown, privateFeeds }
}
