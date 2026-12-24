import {
  type BotConfiguration,
  type BotProfile,
  LIBRARY_KIND,
  SOURCE_KIND,
  type PublicBot,
  type PublicBotRuns,
  type PublishBlock,
  PUBLISH_BLOCK,
  readStoredConfiguration,
  type UpdateBotProfile
} from '@quaerentor/contracts'
import { type Clock, failed, type Result, succeeded } from '@quaerentor/kernel'
import { z } from 'zod'
import { normalizedAddress, type PublicSources } from '../../library/index.js'
import { type LibraryRuns, PUBLIC_RUN_COUNT, publicRunOf } from './library-runs.js'
import { publicBotOf, publicFilePathOf } from './public-view.js'
import { type BotFacts, isPublic, publishObstacle } from './public-rule.js'
import type { BotsLibraryStore, BotWithProfile, LibraryCounts, StoredPublicBot } from './bots-library-store.js'

const isId = (id: string): boolean => z.uuid().safeParse(id).success

/** The token of `BotsLibrary` among the providers. */
export const BOTS_LIBRARY = Symbol('BotsLibrary')

/** Why the profile of a bot was not changed. */
export const PROFILE_FAILURE = {
  /** No bot of the user has this id (another user's bot is not told apart from none). */
  NotFound: 'not-found',
  /** An admin blocked the bot or took away the user's right, or the account is not active: the bot is not published. */
  Refused: 'refused',
  /** The user has no name and the bot is not anonymous. */
  AuthorUnnamed: 'author-unnamed'
} as const
export type ProfileFailure =
  | typeof PROFILE_FAILURE.NotFound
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

/** The profile as its owner reads it. */
function profileOf(bot: BotWithProfile): BotProfile {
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
    reviewReason: profile.reviewReason,
    blocked: profile.blocked,
    blockedReason: profile.blocked ? profile.blockedReason : null,
    mayPublish: owner.mayPublish,
    mayPublishReason: owner.mayPublish ? null : owner.publishDeniedReason,
    public: isPublic(facts),
    blockedBy: publishObstacle(facts),
    authorName: owner.name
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
    private readonly runs: LibraryRuns
  ) {}

  async profileOf(userId: string, botId: string): Promise<Result<BotProfile, ProfileFailure>> {
    const bot = isId(botId) ? await this.store.profileOf(userId, botId) : null
    return bot === null || bot.deleted ? failed(PROFILE_FAILURE.NotFound) : succeeded(profileOf(bot))
  }

  /**
   * Changes the profile. Switching the bot on is refused while an admin blocked the bot or took the user's right to publish, and for a user with no
   * name unless the bot is anonymous; taking it out, and every other change, is never refused.
   */
  async update(userId: string, botId: string, change: UpdateBotProfile): Promise<Result<BotProfile, ProfileFailure>> {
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
    const saved = await this.store.saveProfile(userId, botId, { ...change, ...(switchedOn && { publishedAt: at }) }, at)
    return saved ? this.profileOf(userId, botId) : failed(PROFILE_FAILURE.NotFound)
  }

  /** A bot as everyone reads it; nothing for a bot that is not public, whoever asks. */
  async publicBot(botId: string): Promise<PublicBot | null> {
    const found = await this.publicStored(botId)
    if (found === null) return null
    const { stored, configuration } = found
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

  /** The last few runs of a public bot that published a post; nothing for a bot that is not public, whoever asks. */
  async publicRuns(botId: string): Promise<PublicBotRuns | null> {
    const found = await this.publicStored(botId)
    if (found === null) return null
    const channels = found.configuration.destinations.map(({ channel }) => channel)
    const runs = await this.runs.publishedRuns(botId, PUBLIC_RUN_COUNT)
    return { runs: runs.map((run) => publicRunOf(run, channels)) }
  }

  /** A bot that is public by the one rule, with its settings as they are read; nothing for one that is not public or whose settings cannot be read. */
  private async publicStored(
    botId: string
  ): Promise<{ stored: StoredPublicBot; configuration: BotConfiguration } | null> {
    const stored = isId(botId) ? await this.store.publicBot(botId) : null
    if (stored === null) return null
    const reading = readStoredConfiguration(stored.configuration)
    return reading.readable ? { stored, configuration: reading.configuration } : null
  }
}
