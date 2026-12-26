import { BOT_REVIEW_STATE, type BotReviewState, PUBLISH_BLOCK, type PublishBlock } from '@quaerentor/contracts'

/** The user whose bot it is, as far as the rule of the library cares. */
export interface OwnerFacts {
  /** The account is active: not waiting on the waiting list and not blocked by an admin. */
  readonly active: boolean
  /** The user asked to delete the account, which takes their bots out of the library at once. */
  readonly deleting: boolean
  /** An admin has not taken away the user's right to publish. */
  readonly mayPublish: boolean
  /** The user has a name to show as the author's. */
  readonly named: boolean
}

/** What the rule reads of a bot and its profile. */
export interface BotFacts {
  readonly published: boolean
  readonly deleted: boolean
  /** An admin blocked the bot. */
  readonly blocked: boolean
  readonly review: BotReviewState
  readonly anonymous: boolean
  /** The bot has a snapshot that everyone reads (I-199): the library shows nothing else of it. */
  readonly snapshot: boolean
  readonly owner: OwnerFacts
}

/** The states of the review in which a bot may be seen: no review was asked, or an admin approved it. */
export const SEEN_REVIEW_STATES: readonly BotReviewState[] = [BOT_REVIEW_STATE.None, BOT_REVIEW_STATE.Approved]

/**
 * What keeps a bot from the library whatever its user does, named so that the owner can be told: the first in the order of the rule, none
 * when nothing does. It is also what refuses a request to publish. A review that has not approved the bot is not one of them: the user may
 * ask, and the bot waits.
 */
export function publishObstacle(facts: BotFacts): PublishBlock | null {
  const { owner } = facts
  if (!owner.active || owner.deleting) return PUBLISH_BLOCK.AccountNotActive
  if (facts.blocked) return PUBLISH_BLOCK.BotBlocked
  if (!owner.mayPublish) return PUBLISH_BLOCK.UserMayNotPublish
  if (!facts.anonymous && !owner.named) return PUBLISH_BLOCK.AuthorUnnamed
  return null
}

/**
 * **When a bot is public** (task 25.1), the one rule that every page and endpoint of the bots library reads: its user published it, it is
 * not deleted and not blocked, it does not wait for a review and was not rejected in one, it has a public snapshot (I-199), and its user may publish and is not blocked.
 * A user who is being deleted takes their bots out too, and a bot that names its author needs an author with a name: an email never takes
 * the place of one.
 *
 * The store reads the same rule as a filter (`publicBotWhere` of the infrastructure); a test holds the two together.
 */
export function isPublic(facts: BotFacts): boolean {
  return (
    facts.published &&
    !facts.deleted &&
    facts.snapshot &&
    SEEN_REVIEW_STATES.includes(facts.review) &&
    publishObstacle(facts) === null
  )
}
