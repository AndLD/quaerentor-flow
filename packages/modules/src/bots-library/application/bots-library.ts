import {
  BOT_IMAGE_SLOT,
  BOT_REVIEW_STATE,
  type BotConfiguration,
  type BotProfile,
  LIBRARY_KIND,
  SOURCE_KIND,
  type PublicBot,
  type PublicBotRuns,
  type PublishBlock,
  PUBLISH_BLOCK,
  readStoredConfiguration,
  type TagSuggestions,
  type UpdateBotProfile
} from '@quaerentor/contracts'
import { type Clock, failed, type Notifier, NOTIFICATION_KIND, type Result, succeeded } from '@quaerentor/kernel'
import { z } from 'zod'
import type { BotImages } from '../../bot-images/index.js'
import { normalizedAddress, type PublicSources } from '../../library/index.js'
import { type LibraryRuns, PUBLIC_RUN_COUNT, publicRunOf } from './library-runs.js'
import { publicBotOf, publicFilePathOf } from './public-view.js'
import { type BotFacts, isPublic, publishObstacle } from './public-rule.js'
import type { ReviewRules } from './review-rules.js'
import {
  type BotsLibraryStore,
  type BotWithProfile,
  type LibraryCounts,
  PROFILE_SAVE,
  type ProfileChange,
  type StoredPublicBot
} from './bots-library-store.js'

const isId = (id: string): boolean => z.uuid().safeParse(id).success

/** The token of `BotsLibrary` among the providers. */
export const BOTS_LIBRARY = Symbol('BotsLibrary')

/** Why the profile of a bot was not changed. */
export const PROFILE_FAILURE = {
  /** No bot of the user has this id (another user's bot is not told apart from none). */
  NotFound: 'not-found',
  /** An admin blocked the bot or took away the user's right, or the account is not active: the bot is not published. */
  Refused: 'refused',
  /** Other requests of the owner kept changing the profile, so that this one could not be saved: it is asked again. */
  Busy: 'busy',
  /** The user has no name and the bot is not anonymous. */
  AuthorUnnamed: 'author-unnamed'
} as const
export type ProfileFailure =
  | typeof PROFILE_FAILURE.NotFound
  | typeof PROFILE_FAILURE.Busy
  | typeof PROFILE_FAILURE.AuthorUnnamed
  | { readonly refused: Exclude<PublishBlock, typeof PUBLISH_BLOCK.AuthorUnnamed>; readonly reason: string | null }

const factsOf = ({ profile, owner, deleted }: BotWithProfile, change: UpdateBotProfile = {}): BotFacts => ({
  published: change.published ?? profile.published,
  deleted,
  blocked: profile.blocked,
  review: profile.review,
  anonymous: change.anonymous ?? profile.anonymous,
  owner
})

/** How many times a save of the profile is tried again when another request changed the profile meanwhile. */
const MOST_SAVE_ATTEMPTS = 5

/** How many tags the suggestions of the settings hold at most. */
const MOST_SUGGESTED_TAGS = 40

/** The profile as its owner reads it. */
function profileOf(bot: BotWithProfile, imagesAvailable: boolean, reviewRequired: boolean): BotProfile {
  const { profile, owner } = bot
  const facts = factsOf(bot)
  return {
    botId: bot.botId,
    published: profile.published,
    publishedAt: profile.publishedAt?.toISOString() ?? null,
    anonymous: profile.anonymous,
    description: profile.description,
    image: profile.imageKey === null ? null : publicFilePathOf(profile.imageKey),
    coverImage: profile.coverImageKey === null ? null : publicFilePathOf(profile.coverImageKey),
    coverColor: profile.coverColor,
    review: profile.review,
    reviewReason: profile.review === BOT_REVIEW_STATE.Rejected ? profile.reviewReason : null,
    reviewRequired,
    blocked: profile.blocked,
    blockedReason: profile.blocked ? profile.blockedReason : null,
    mayPublish: owner.mayPublish,
    mayPublishReason: owner.mayPublish ? null : owner.publishDeniedReason,
    public: isPublic(facts),
    blockedBy: publishObstacle(facts),
    authorName: owner.name,
    imagesAvailable
  }
}

/**
 * The bots library (task 25.1): a user's own edit of the public profile of a bot, and the public view of a bot, built by the one rule of when
 * a bot is public. The pages that list the bots, like and copy them (tasks 25.3 to 25.6) read the same rule and the same counts.
 */
export class BotsLibrary {
  constructor(
    private readonly store: BotsLibraryStore,
    private readonly counts: LibraryCounts,
    private readonly sources: Pick<PublicSources, 'of'>,
    private readonly clock: Clock,
    private readonly images: Pick<BotImages, 'available' | 'remove'>,
    private readonly runs: LibraryRuns,
    private readonly review: Pick<ReviewRules, 'holdingFor'>,
    private readonly notifier: Pick<Notifier, 'tellAdmins'>
  ) {}

  async profileOf(userId: string, botId: string): Promise<Result<BotProfile, ProfileFailure>> {
    const bot = isId(botId) ? await this.store.profileOf(userId, botId) : null
    if (bot === null || bot.deleted) return failed(PROFILE_FAILURE.NotFound)
    // What the page says before the first publishing: whether a bot of this user would wait for an admin
    const { review } = await this.review.holdingFor(userId)
    return succeeded(profileOf(bot, this.images.available, review))
  }

  /**
   * Changes the profile. Switching the bot on is refused while an admin blocked the bot or took the user's right to publish, and for a user with no
   * name unless the bot is anonymous; taking it out, and every other change, is never refused.
   */
  async update(userId: string, botId: string, change: UpdateBotProfile): Promise<Result<BotProfile, ProfileFailure>> {
    // The review is decided from the profile as it was read, and the save holds only if the profile is still so: when another request of the same
    // owner changed it meanwhile (a switch off and a switch on at once), the profile is read again and decided anew
    for (let attempt = 0; attempt < MOST_SAVE_ATTEMPTS; attempt += 1) {
      const done = await this.tryUpdate(userId, botId, change)
      if (done !== PROFILE_SAVE.Conflict) return done
    }
    return failed(PROFILE_FAILURE.Busy)
  }

  private async tryUpdate(
    userId: string,
    botId: string,
    change: UpdateBotProfile
  ): Promise<Result<BotProfile, ProfileFailure> | typeof PROFILE_SAVE.Conflict> {
    const bot = isId(botId) ? await this.store.profileOf(userId, botId) : null
    if (bot === null || bot.deleted) return failed(PROFILE_FAILURE.NotFound)
    const next = factsOf(bot, change)
    const wouldShow = change.published === true || (next.published && change.anonymous === false)
    const obstacle = wouldShow ? publishObstacle(next) : null
    if (obstacle === PUBLISH_BLOCK.AuthorUnnamed) return failed(PROFILE_FAILURE.AuthorUnnamed)
    if (obstacle !== null) {
      const reason = obstacle === PUBLISH_BLOCK.BotBlocked ? bot.profile.blockedReason : bot.owner.publishDeniedReason
      return failed({ refused: obstacle, reason })
    }
    const at = this.clock.now()
    const switchedOn = change.published === true && !bot.profile.published
    const review = await this.reviewOf(userId, bot, change, at)
    const edited =
      (change.description !== undefined && change.description !== bot.profile.description) ||
      (change.anonymous !== undefined && change.anonymous !== bot.profile.anonymous) ||
      (change.coverColor !== undefined && change.coverColor !== bot.profile.coverColor)
    const saved = await this.store.saveProfile(
      userId,
      botId,
      { ...change, ...(switchedOn && { publishedAt: at }), ...(review && { review }), ...(edited && { edited }) },
      at,
      { exists: bot.hasProfile, published: bot.profile.published, review: bot.profile.review }
    )
    if (saved === PROFILE_SAVE.Conflict) return PROFILE_SAVE.Conflict
    if (saved === PROFILE_SAVE.Missing) return failed(PROFILE_FAILURE.NotFound)
    if (review?.state === BOT_REVIEW_STATE.Waiting) {
      // The admins who review the library are told once for each asking; a failed notice never undoes the save
      await this.notifier.tellAdmins({
        kind: NOTIFICATION_KIND.BotAwaitsLibraryReview,
        params: { botId, botName: bot.name },
        key: `${NOTIFICATION_KIND.BotAwaitsLibraryReview}:${botId}:${at.toISOString()}`
      })
    }
    // A cover is an image or a colour, never both: a colour chosen takes the image away, and deletes its file
    if (change.coverColor != null) await this.images.remove(userId, botId, BOT_IMAGE_SLOT.Cover)
    return this.profileOf(userId, botId)
  }

  /**
   * What a save does to the review (task 25.10). A bot taken out of the library, or whose request is taken back, has none; one switched on, or asked
   * for again after a rejection, waits where the review holds for its user now and is public at once where it does not. The value is read when the
   * user asks and at no other time. Nothing for a save that neither switches the bot off nor asks.
   */
  private async reviewOf(
    userId: string,
    bot: BotWithProfile,
    change: UpdateBotProfile,
    at: Date
  ): Promise<ProfileChange['review']> {
    if (change.published === false) {
      return bot.profile.review === BOT_REVIEW_STATE.None
        ? undefined
        : { state: BOT_REVIEW_STATE.None, basis: null, ruleId: null, askedAt: null }
    }
    const asks =
      change.published === true && (!bot.profile.published || bot.profile.review === BOT_REVIEW_STATE.Rejected)
    if (!asks) return undefined
    const holding = await this.review.holdingFor(userId)
    return holding.review
      ? { state: BOT_REVIEW_STATE.Waiting, basis: holding.basis, ruleId: holding.rule?.id ?? null, askedAt: at }
      : { state: BOT_REVIEW_STATE.None, basis: null, ruleId: null, askedAt: null }
  }

  /**
   * A bot of the user as everyone would read it, built by the same code as the public view, also before it is published and while it is hidden;
   * nothing for a bot of another user or a deleted one. Its owner alone asks, so it tells nothing that the public view would not.
   */
  async previewOf(userId: string, botId: string): Promise<PublicBot | null> {
    const stored = isId(botId) ? await this.store.previewBot(userId, botId, this.clock.now()) : null
    return stored === null ? null : this.publicView(stored)
  }

  /** The tags that the public bots of other users use, the most used first: what the settings of a bot suggest. */
  async tagSuggestions(userId: string): Promise<TagSuggestions> {
    const used = new Map<string, number>()
    for (const keys of await this.store.publicTagKeys(userId)) {
      for (const key of keys) used.set(key, (used.get(key) ?? 0) + 1)
    }
    const tags = [...used]
      .sort(([first, many], [second, more]) => more - many || first.localeCompare(second))
      .slice(0, MOST_SUGGESTED_TAGS)
      .map(([key]) => key)
    return { tags }
  }

  /** A bot as everyone reads it; nothing for a bot that is not public, whoever asks. */
  async publicBot(botId: string): Promise<PublicBot | null> {
    const stored = isId(botId) ? await this.store.publicBot(botId) : null
    return stored === null ? null : this.publicView(stored)
  }

  /** The last few runs of a public bot that published a post; nothing for a bot that is not public, whoever asks. */
  async publicRuns(botId: string): Promise<PublicBotRuns | null> {
    const stored = isId(botId) ? await this.store.publicBot(botId) : null
    return stored === null ? null : this.runsOf(stored)
  }

  /**
   * The same runs of a bot of the user, public or not, for the preview of its page: nothing for a bot of another user or a deleted one. Its
   * owner alone asks, and the runs are cleaned as they are for everyone.
   */
  async previewRuns(userId: string, botId: string): Promise<PublicBotRuns | null> {
    const stored = isId(botId) ? await this.store.previewBot(userId, botId, this.clock.now()) : null
    return stored === null ? null : this.runsOf(stored)
  }

  /** The runs of a bot as the store read it, cleaned for the public; nothing for settings that this version cannot read. */
  private async runsOf(stored: StoredPublicBot): Promise<PublicBotRuns | null> {
    const reading = readStoredConfiguration(stored.configuration)
    if (!reading.readable) return null
    const channels = reading.configuration.destinations.map(({ channel }) => channel)
    const runs = await this.runs.publishedRuns(stored.id, PUBLIC_RUN_COUNT)
    return { runs: runs.map((run) => publicRunOf(run, channels)) }
  }

  /** The public view of a bot as the store read it; nothing for settings that this version cannot read. */
  private async publicView(stored: StoredPublicBot): Promise<PublicBot | null> {
    const botId = stored.id
    const reading = readStoredConfiguration(stored.configuration)
    if (!reading.readable) return null
    const configuration: BotConfiguration = reading.configuration
    const [counts, suggested, lastRuns] = await Promise.all([
      this.counts.of([botId]),
      this.sources.of(botId),
      this.runs.lastRunOf([botId])
    ])
    // A feed added in a draft is in the library's table at once: only the feeds of the live settings are shown
    const liveFeeds = new Set(
      configuration.sources.sources.flatMap((source) =>
        source.kind === SOURCE_KIND.Rss
          ? source.feeds.map(({ url }) => normalizedAddress(LIBRARY_KIND.Feed, url) ?? url)
          : []
      )
    )
    const sources = suggested.filter(({ kind, address }) => kind !== LIBRARY_KIND.Feed || liveFeeds.has(address))
    return publicBotOf({
      id: stored.id,
      name: stored.name,
      configuration,
      profile: {
        description: stored.profile.description,
        imageKey: stored.profile.imageKey,
        coverImageKey: stored.profile.coverImageKey,
        coverColor: stored.profile.coverColor,
        publishedAt: stored.profile.publishedAt,
        anonymous: stored.profile.anonymous,
        promoted: stored.profile.promoted
      },
      author: stored.author,
      likes: counts.get(botId)?.likes ?? 0,
      lastRunAt: lastRuns.get(botId) ?? null,
      sources
    })
  }
}
