import {
  BOT_REVIEW_STATE,
  type BotProfile,
  LIBRARY_DIFFERENCE,
  type LibraryDifference,
  type PublicBot,
  type PublicBotRuns,
  type PublishBlock,
  PUBLISH_BLOCK,
  type PublicChannelOffer,
  readStoredConfiguration,
  type SnapshotState,
  type TagSuggestions,
  type UpdateBotProfile
} from '@quaerentor/contracts'
import { type Clock, failed, type Notifier, NOTIFICATION_KIND, type Result, succeeded } from '@quaerentor/kernel'
import { z } from 'zod'
import type { BotImages } from '../../bot-images/index.js'
import type { PublicSources } from '../../library/index.js'
import { type LibraryRuns, PUBLIC_RUN_COUNT, publicRunOf } from './library-runs.js'
import { CHANNEL_REFUSAL, type ChannelRefusal, chosenFrom, offeredChannels } from './public-channels.js'
import { publicBotOf, publicFilePathOf } from './public-view.js'
import { askingFor, factsOf, sourcesViewOf, TAKEN_OUT_REVIEW } from './asking.js'
import { AutomaticUpdate } from './automatic-update.js'
import { isPublic, publishObstacle } from './public-rule.js'
import type { ReviewRules } from './review-rules.js'
import { differencesOf, liveContentOf, type SnapshotContent, type SourcesView } from './snapshot-content.js'
import {
  type BotsLibraryStore,
  type BotWithProfile,
  type LibraryCounts,
  PROFILE_SAVE,
  SNAPSHOT_STATUS,
  type StoredPublicBot,
  TAKE_BACK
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
  AuthorUnnamed: 'author-unnamed',
  /** An update of a bot that is not in the library: it is published first (I-199). */
  NotPublished: 'not-published',
  /** The settings of the bot as they are saved cannot be read by this version, so no snapshot is made of them. */
  Unreadable: 'unreadable',
  /** An update or a first publishing waits for an admin: it is not asked for again until they decide or the user takes it back (I-211). */
  UpdateWaits: 'update-waits',
  /** No update waits for an admin, so there is nothing to take back (I-211). */
  NoUpdateWaits: 'no-update-waits'
} as const
export type ProfileFailure =
  | typeof PROFILE_FAILURE.NotFound
  | typeof PROFILE_FAILURE.Busy
  | typeof PROFILE_FAILURE.AuthorUnnamed
  | typeof PROFILE_FAILURE.NotPublished
  | typeof PROFILE_FAILURE.Unreadable
  | typeof PROFILE_FAILURE.UpdateWaits
  | typeof PROFILE_FAILURE.NoUpdateWaits
  | { readonly channel: ChannelRefusal }
  | { readonly refused: Exclude<PublishBlock, typeof PUBLISH_BLOCK.AuthorUnnamed>; readonly reason: string | null }

/**
 * Whether a snapshot of the bot waits for an admin now (I-211): an update of a public bot, or a first publishing that no admin has rejected (a rejected
 * one keeps its snapshot, which the admin reads, and does not wait). Only one waits at a time.
 */
export const waitsForReview = ({ profile, snapshots }: BotWithProfile): boolean =>
  snapshots.waiting !== null && profile.review !== BOT_REVIEW_STATE.Rejected

/** How many times a save of the profile is tried again when another request changed the profile meanwhile. */
const MOST_SAVE_ATTEMPTS = 5

/** How many tags the suggestions of the settings hold at most. */
const MOST_SUGGESTED_TAGS = 40

/**
 * The bots library (task 25.1): a user's own edit of the public profile of a bot, and the public view of a bot, built by the one rule of when
 * a bot is public. The pages that list the bots, like and copy them (tasks 25.3 to 25.6) read the same rule and the same counts.
 *
 * **A bot in the library is a snapshot** (I-199): what the public sees is made when the bot is published and when its user presses "Update in the
 * library", and no other save changes it. What still holds at once is what is not in the snapshot: taking the bot out, being anonymous, hiding the
 * history, an admin's act, the author's name and avatar, the likes.
 */
export class BotsLibrary {
  /** The update of the public snapshot by itself (I-203): asked after an automatic version of a bot, and when its checkbox is switched on. */
  private readonly automatic: AutomaticUpdate

  constructor(
    private readonly store: BotsLibraryStore,
    private readonly counts: LibraryCounts,
    private readonly sources: Pick<PublicSources, 'of' | 'privateFeedsOf'>,
    private readonly clock: Clock,
    private readonly images: Pick<BotImages, 'available' | 'discardUnused'>,
    private readonly runs: LibraryRuns,
    private readonly review: Pick<ReviewRules, 'holdingFor'>,
    private readonly notifier: Pick<Notifier, 'tellAdmins'>
  ) {
    this.automatic = new AutomaticUpdate(store, sources, clock)
  }

  /** Lets the public snapshot of a bot follow it when its user allows and no change by hand waits; nothing otherwise (I-203). */
  follow(botId: string): Promise<void> {
    return this.automatic.follow(botId)
  }

  async profileOf(userId: string, botId: string): Promise<Result<BotProfile, ProfileFailure>> {
    const bot = isId(botId) ? await this.store.profileOf(userId, botId) : null
    if (bot === null || bot.deleted) return failed(PROFILE_FAILURE.NotFound)
    return succeeded(await this.profileFrom(userId, bot))
  }

  /** The profile as its owner reads it, from the bot as the store gave it. */
  private async profileFrom(userId: string, bot: BotWithProfile): Promise<BotProfile> {
    const { profile, owner, snapshots } = bot
    const facts = factsOf(bot)
    // What the page says before the press: whether an admin reads what the next press makes, and nothing of which rule asks it
    const holding = await this.review.holdingFor(userId)
    const reviewRequired = snapshots.public !== null || profile.everPublic ? holding.reviewUpdates : holding.review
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
      imagesAvailable: this.images.available,
      hideRuns: profile.hideRuns,
      autoUpdate: profile.autoUpdate,
      channels: this.channelOffersOf(bot),
      snapshot: await this.snapshotStateOf(bot)
    }
  }

  /** The live Telegram channels of the bot as its owner sees them: each with its switch, what the page would show of it and the presses of its button (I-243). */
  private channelOffersOf({ live, profile, presses }: BotWithProfile): PublicChannelOffer[] {
    const reading = readStoredConfiguration(live.configuration)
    if (!reading.readable) return []
    const chosen = new Map(profile.channels.map((channel) => [channel.destinationId, channel]))
    return offeredChannels(reading.configuration).map(({ destinationId, address, named }) => {
      const on = chosen.get(destinationId)
      const switchedOn = on?.address === address ? on : undefined
      return {
        destinationId,
        address,
        named,
        on: switchedOn !== undefined,
        name: switchedOn?.name ?? '',
        link: named || switchedOn === undefined ? null : switchedOn.link,
        presses: presses.get(destinationId) ?? { total: 0, recent: 0 }
      }
    })
  }

  /** Where the snapshot of a bot stands and what the bot as it is saved differs in from it. */
  private async snapshotStateOf(bot: BotWithProfile): Promise<SnapshotState> {
    const { profile, snapshots, live } = bot
    const newest = snapshots.waiting ?? snapshots.public
    let automatic = false
    let differences: SnapshotState['differences'] = []
    if (profile.published && newest !== null) {
      const now = await this.contentOf(bot)
      differences =
        now === null || newest.content === null
          ? [LIBRARY_DIFFERENCE.Other]
          : differencesOf(now, newest.content, live.fingerprint === newest.fingerprint)
      // Told with the differences: whether the user made none of them by hand, so that the page says which change waits and why
      automatic = differences.length > 0 && !(await this.store.changedByHandSince(bot.botId, newest.botVersion))
    }
    return {
      publicAt: snapshots.public?.madeAt.toISOString() ?? null,
      waitingAt: snapshots.waiting?.madeAt.toISOString() ?? null,
      differences,
      rejectedReason: snapshots.waiting === null ? profile.updateReason : null,
      hiddenRuns:
        profile.published && profile.publishedAt !== null && snapshots.public !== null
          ? await this.runs.hiddenCount(bot.botId, profile.publishedAt)
          : 0,
      automatic,
      locked: waitsForReview(bot)
    }
  }

  /** What the library says of the bot's sources: those it shows, and the feeds the bot's user keeps private. */
  private sourcesOf(botId: string): Promise<SourcesView> {
    return sourcesViewOf(this.sources, botId)
  }

  /** What a snapshot made now would hold of the bot; nothing when its settings as they are saved cannot be read. */
  private async contentOf(bot: BotWithProfile): Promise<SnapshotContent | null> {
    const reading = readStoredConfiguration(bot.live.configuration)
    if (!reading.readable) return null
    const { profile } = bot
    return liveContentOf({
      name: bot.name,
      configuration: reading.configuration,
      description: profile.description,
      imageKey: profile.imageKey,
      coverImageKey: profile.coverImageKey,
      coverColor: profile.coverColor,
      sources: await this.sourcesOf(bot.botId),
      channels: profile.channels
    })
  }

  /**
   * Changes the profile. Switching the bot on is refused while an admin blocked the bot or took the user's right to publish, and for a user with no
   * name unless the bot is anonymous; taking it out, and every other change, is never refused. Switching on makes the first snapshot; the other
   * changes of the profile (the description, the cover) are of the bot and reach the public with the next update.
   */
  update(userId: string, botId: string, change: UpdateBotProfile): Promise<Result<BotProfile, ProfileFailure>> {
    return this.retried(userId, botId, (bot, at) => this.updateFrom(userId, bot, change, at, false))
  }

  /**
   * "Update in the library" (I-199): the snapshot is made again of the bot as it is saved now. It replaces the public one, or, where an admin reads
   * updates first, it waits and the public one stays public; a newer one takes the place of the one that waits. A bot whose first publishing waited
   * or was rejected is asked for again.
   */
  updateSnapshot(userId: string, botId: string): Promise<Result<BotProfile, ProfileFailure>> {
    return this.retried(userId, botId, (bot, at) => this.updateFrom(userId, bot, { published: true }, at, true))
  }

  /**
   * "Take back the update" (I-211): the snapshot that waits for an admin is deleted and nothing else, so the public snapshot, the likes, the history, the
   * places and the changes in the bot stay, and the button of the update is free again. An admin who has the update open is refused as stale, and nobody
   * is told. A first publishing is not taken back here: the bot is taken out of the library.
   */
  async takeBackUpdate(userId: string, botId: string): Promise<Result<BotProfile, ProfileFailure>> {
    const taken = isId(botId)
      ? await this.store.takeBackUpdate(userId, botId)
      : { outcome: TAKE_BACK.Missing, released: [] }
    if (taken.outcome === TAKE_BACK.Missing) return failed(PROFILE_FAILURE.NotFound)
    if (taken.outcome === TAKE_BACK.NothingWaits) return failed(PROFILE_FAILURE.NoUpdateWaits)
    // A picture that only the update showed is deleted if nothing else shows it; a failure to delete never undoes the taking back
    await this.images.discardUnused(taken.released)
    return this.profileOf(userId, botId)
  }

  private async retried(
    userId: string,
    botId: string,
    attempt: (
      bot: BotWithProfile,
      at: Date
    ) => Promise<Result<BotProfile, ProfileFailure> | typeof PROFILE_SAVE.Conflict>
  ): Promise<Result<BotProfile, ProfileFailure>> {
    // The review is decided from the profile as it was read, and the save holds only if the profile and its snapshots are still so: when another
    // request of the same owner changed them meanwhile (a switch off and a switch on at once, two updates), they are read again and decided anew
    for (let tried = 0; tried < MOST_SAVE_ATTEMPTS; tried += 1) {
      const bot = isId(botId) ? await this.store.profileOf(userId, botId) : null
      if (bot === null || bot.deleted) return failed(PROFILE_FAILURE.NotFound)
      const done = await attempt(bot, this.clock.now())
      if (done !== PROFILE_SAVE.Conflict) return done
    }
    return failed(PROFILE_FAILURE.Busy)
  }

  private async updateFrom(
    userId: string,
    bot: BotWithProfile,
    change: UpdateBotProfile,
    at: Date,
    pressed: boolean
  ): Promise<Result<BotProfile, ProfileFailure> | typeof PROFILE_SAVE.Conflict> {
    const { botId, profile, snapshots } = bot
    // The channels switched on come as what the owner typed, and go to the store checked and whole: against the bot as it is saved now, a live Telegram
    // channel of it, and a link that is Telegram's
    const { channels: asked, ...profileChange } = change
    let channels: ReturnType<typeof chosenFrom> | undefined
    if (asked !== undefined) {
      const reading = readStoredConfiguration(bot.live.configuration)
      channels = reading.readable ? chosenFrom(reading.configuration, asked) : failed(CHANNEL_REFUSAL.NotOffered)
      if (!channels.ok) return failed({ channel: channels.error })
    }
    if (pressed && !profile.published) return failed(PROFILE_FAILURE.NotPublished)
    const next = factsOf(bot, change)
    const wouldShow = change.published === true || (next.published && change.anonymous === false)
    const obstacle = wouldShow ? publishObstacle(next) : null
    if (obstacle === PUBLISH_BLOCK.AuthorUnnamed) return failed(PROFILE_FAILURE.AuthorUnnamed)
    if (obstacle !== null) {
      const reason = obstacle === PUBLISH_BLOCK.BotBlocked ? profile.blockedReason : bot.owner.publishDeniedReason
      return failed({ refused: obstacle, reason })
    }
    const switchedOn = change.published === true && !profile.published
    const asks = pressed || switchedOn || (change.published === true && profile.review === BOT_REVIEW_STATE.Rejected)
    // One update waits at a time (I-211): nothing is asked for again while an admin reads one. A decision, or the user's taking back, frees it; a press
    // that came at the same moment as either is refused by the save as a conflict, and is read again here
    if (asks && waitsForReview(bot)) return failed(PROFILE_FAILURE.UpdateWaits)
    const asking = await askingFor(this.review, userId, bot, at, asks)
    const saved = await this.store.saveProfile(
      userId,
      botId,
      {
        ...profileChange,
        ...(channels?.ok === true && { channels: channels.value }),
        ...(switchedOn && { publishedAt: at }),
        ...(asking !== undefined && {
          snapshot: { place: asking.place, sources: () => this.sourcesOf(botId) },
          ...(asking.review && { review: asking.review })
        }),
        ...(change.published === false && { takeOut: true, review: TAKEN_OUT_REVIEW })
      },
      at,
      {
        exists: bot.hasProfile,
        published: profile.published,
        review: profile.review,
        waiting: snapshots.waiting?.id ?? null,
        public: snapshots.public?.id ?? null
      }
    )
    if (saved.outcome === PROFILE_SAVE.Conflict) return PROFILE_SAVE.Conflict
    if (saved.outcome === PROFILE_SAVE.Missing) return failed(PROFILE_FAILURE.NotFound)
    if (saved.outcome === PROFILE_SAVE.Unreadable) return failed(PROFILE_FAILURE.Unreadable)
    // A picture that the snapshots left is deleted if nothing else shows it; a failure to delete never undoes the save
    await this.images.discardUnused(saved.released)
    if (asking?.place === SNAPSHOT_STATUS.Waiting) {
      // The admins who review the library are told once for each asking; a failed notice never undoes the save
      await this.notifier.tellAdmins({
        kind: NOTIFICATION_KIND.BotAwaitsLibraryReview,
        params: { botId, botName: bot.name },
        key: `${NOTIFICATION_KIND.BotAwaitsLibraryReview}:${botId}:${at.toISOString()}`
      })
    }
    // A bot that an admin gave a place, and whose public snapshot its user has just replaced, is told to the admins once, until one of them looks again (I-208)
    if (asking?.place === SNAPSHOT_STATUS.Public && (await this.store.claimChangeNotice(botId, at))) {
      await this.notifier.tellAdmins({
        kind: NOTIFICATION_KIND.PlacedBotChanged,
        params: { botId, botName: bot.name },
        key: `${NOTIFICATION_KIND.PlacedBotChanged}:${botId}:${at.toISOString()}`
      })
    }
    // Switching the checkbox on while only automatic changes wait updates the snapshot at once (I-203); with a change by hand waiting it changes nothing
    if (change.autoUpdate === true) await this.automatic.follow(botId)
    return this.profileOf(userId, botId)
  }

  /**
   * A bot of the user as everyone would read it after an update: built by the same code as the public view from the bot as it is saved now, also before
   * it is published and while it is hidden; nothing for a bot of another user or a deleted one. Its owner alone asks, so it tells nothing that the
   * public view would not.
   */
  async previewOf(userId: string, botId: string): Promise<PublicBot | null> {
    const stored = isId(botId)
      ? await this.store.previewBot(userId, botId, this.clock.now(), await this.sourcesOf(botId))
      : null
    return stored === null ? null : this.publicView(stored, stored.snapshot.fingerprint)
  }

  /**
   * A bot as the admin who reviews it reads it: the snapshot that waits, else the public one, built by the same code as the public view; with the
   * snapshot that is public, so that what differs can be told.
   */
  async reviewOf(botId: string): Promise<{
    readonly bot: PublicBot
    readonly runs: PublicBotRuns
    readonly differences: LibraryDifference[]
  } | null> {
    const found = isId(botId) ? await this.store.reviewBot(botId) : null
    if (found === null) return null
    const read = await this.publicView(found.bot, found.bot.snapshot.fingerprint)
    if (read === null) return null
    const shown = found.bot.snapshot
    // The admin who decides reads where each button leads (no press is counted, and the page of a waiting snapshot has no button that works yet)
    const links = new Map((shown.content?.channels ?? []).map(({ id, link }) => [id, link]))
    const bot = {
      ...read,
      channels: read.channels.map((channel) => ({ ...channel, join: links.get(channel.id) ?? channel.join }))
    }
    const against = found.public
    const differences =
      against === null || against.id === shown.id
        ? []
        : shown.content === null || against.content === null
          ? [LIBRARY_DIFFERENCE.Other]
          : differencesOf(shown.content, against.content, shown.fingerprint === against.fingerprint)
    return { bot, runs: await this.runsOf(found.bot, shown.fingerprint), differences }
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

  /** A bot as everyone reads it, from its public snapshot; nothing for a bot that is not public, whoever asks. */
  async publicBot(botId: string): Promise<PublicBot | null> {
    const stored = isId(botId) ? await this.store.publicBot(botId) : null
    return stored === null ? null : this.publicView(stored, null)
  }

  /**
   * The link that the button of a channel of a public bot leads to (I-243), the one stored for the channel in the snapshot that everyone reads; nothing for
   * a bot that is not public or a channel that is not shown now: no address is ever taken from a request.
   */
  async channelLink(botId: string, channelId: string): Promise<string | null> {
    const stored = isId(botId) ? await this.store.publicBot(botId) : null
    if (stored === null || !stored.channelIds.includes(channelId)) return null
    return stored.snapshot.content?.channels.find(({ id }) => id === channelId)?.link ?? null
  }

  /**
   * The last few runs of a public bot that published a post, made with settings that were published; none when its author hides the history.
   * Nothing for a bot that is not public, whoever asks.
   */
  async publicRuns(botId: string): Promise<PublicBotRuns | null> {
    const stored = isId(botId) ? await this.store.publicBot(botId) : null
    return stored === null ? null : this.runsOf(stored, stored.snapshot.fingerprint)
  }

  /**
   * The same runs of a bot of the user, public or not, for the preview of its page, with the settings as they are saved counted as published:
   * nothing for a bot of another user or a deleted one. Its owner alone asks, and the runs are cleaned as they are for everyone.
   */
  async previewRuns(userId: string, botId: string): Promise<PublicBotRuns | null> {
    const stored = isId(botId)
      ? await this.store.previewBot(userId, botId, this.clock.now(), { shown: [], privateFeeds: new Set() })
      : null
    return stored === null ? null : this.runsOf(stored, stored.snapshot.fingerprint)
  }

  /** The runs of a bot as the store read it, cleaned for the public; the history is none when its author hides it. */
  private async runsOf(stored: StoredPublicBot, current: string): Promise<PublicBotRuns> {
    if (stored.profile.hideRuns) return { runs: [], hidden: true }
    const runs = await this.runs.publishedRuns(stored.id, PUBLIC_RUN_COUNT, current)
    return { runs: runs.map((run) => publicRunOf(run, stored.channels)), hidden: false }
  }

  /**
   * The public view of a bot as the store read it, made of its snapshot; nothing for settings that this version cannot read. `including` is the
   * fingerprint of settings whose runs count too, for a preview.
   */
  private async publicView(stored: StoredPublicBot, including: string | null): Promise<PublicBot | null> {
    const { content } = stored.snapshot
    if (content === null) return null
    const botId = stored.id
    const [counts, lastRuns] = await Promise.all([
      this.counts.of([botId]),
      this.runs.lastRunOf([botId], including ?? undefined)
    ])
    // A channel that its owner switched off, took off the bot or put out of `live` is hidden at once, though the snapshot holds it until the next update
    const shown = new Set(stored.channelIds)
    return publicBotOf({
      id: botId,
      content: { ...content, channels: content.channels.filter(({ id }) => shown.has(id)) },
      profile: {
        publishedAt: stored.profile.publishedAt,
        anonymous: stored.profile.anonymous,
        promoted: stored.profile.promoted
      },
      author: stored.author,
      likes: counts.get(botId)?.likes ?? 0,
      lastRunAt: lastRuns.get(botId) ?? null
    })
  }
}
