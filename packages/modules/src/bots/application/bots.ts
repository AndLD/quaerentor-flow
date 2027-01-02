import { withoutRests } from '../domain/plan-rests.js'
import {
  type AutomaticSources,
  BOT_STATE,
  type BotConfiguration,
  type CreateBot,
  DEFAULT_NEW_BOT_SEARCH,
  DEFAULT_SCHEDULE_TIMES,
  hasOffDigest,
  insecureFeedsOf,
  type NewBotSearch,
  noneLive,
  PAUSE_REASON,
  type PauseReason,
  startingSearchSourcesOf,
  type UpdateBot,
  VERSION_AUTHOR,
  type VersionAuthor,
  withSearchBudgetsOf
} from '@quaerentor/contracts'
import {
  type Clock,
  DEFAULT_RUNNER_GROUP,
  failed,
  NO_READERS,
  type ReaderFeed,
  type Result,
  succeeded
} from '@quaerentor/kernel'
import { BOT_LANGUAGE, type BotLanguage, isOfferedLanguage, type Limit, NETWORK } from '@quaerentor/contracts'
import { atMost, LIMIT, breachedLimit, type Limits } from '../../plans/index.js'
import { nextRunOf } from '../domain/next-run.js'
import { type StarterEntry, withStarterSet } from './starter-sources.js'
import { actorOf, BOT_ACCESS, type BotActing } from '../../bot-access/index.js'
import { channelsChanged, FIRST_VERSION, type OwnerDefaults, withOwnerDefaults } from '../domain/bot-version.js'
import type { UsesChange } from '../../bot-versions/index.js'
import type { BotRetention } from './bot-retention.js'
import type { BotRepository } from './bot-repository.js'
import type { BotSchedules, ScheduledBot } from './bot-schedules.js'
import { BOT_FAILURE, type BotFailure, type BotOverview, type LimitBreach, type StoredBot } from './stored-bot.js'

/** How many automatic versions of a bot the cabinet tells of. */
const AUTOMATIC_VERSIONS_SHOWN = 10

const offeredOrEnglish = (language: BotLanguage): BotLanguage =>
  isOfferedLanguage(language) ? language : BOT_LANGUAGE.English

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * The owner of a request: the signed-in user, or, when a guest of the bot asks, the owner of the bot with the guest in `by` (task 22.1): what they start is
 * the owner's, by the owner's plan and keys, and the version or the run they make names the guest.
 */
export interface BotOwner extends OwnerDefaults, BotActing {
  readonly id: string
}

/** The limits of a user's plan, as the bots read them (the plans module's `UserLimits`). */
export interface BotLimits {
  limitsOf(userId: string): Promise<Limits>
}

/** The schedule a new bot starts with when its request names none: the one an admin set (task 13.14), read at each use; nothing before a first change. */
export type NewBotSchedule = () => Promise<BotConfiguration['schedule'] | undefined>

/** The search services a new bot starts with: the pair an admin chose, read at each use, so that a change works from the next new bot (28.7). */
export type NewBotSearchOf = () => Promise<NewBotSearch>

/**
 * The starter set of a language: the sources of the library that a new bot in that language is given, as an admin ordered them, read at each use so that a change
 * works from the next new bot (28.9). Only entries that are given now come: approved, and a feed that answers. Empty until an admin fills it.
 */
export type StarterSetOf = (language: BotLanguage) => Promise<readonly StarterEntry[]>

/** The token of `Bots` among the providers. */
export const BOTS = Symbol('Bots')

/** A bot's schedule, when it runs on one: an active bot. */
const scheduleOf = (bot: StoredBot): ScheduledBot | null =>
  bot.state === BOT_STATE.Active
    ? {
        id: bot.id,
        runnerGroup: bot.runnerGroup,
        times: bot.configuration.schedule.times,
        timeZone: bot.configuration.timeZone
      }
    : null

/**
 * The facade of the bots module: a user's bots, each change of one checked against its owner and its version, and the queue's mirror of
 * their schedules updated after each change (record 0004).
 */
export class Bots {
  constructor(
    private readonly repository: BotRepository,
    private readonly schedules: BotSchedules,
    private readonly clock: Clock,
    private readonly newId: () => string,
    private readonly limits: BotLimits,
    private readonly newBotSchedule: NewBotSchedule = () => Promise.resolve(undefined),
    private readonly readers: ReaderFeed = NO_READERS,
    private readonly newBotSearch: NewBotSearchOf = () => Promise.resolve(DEFAULT_NEW_BOT_SEARCH),
    private readonly starterSet: StarterSetOf = () => Promise.resolve([])
  ) {}

  /**
   * Whether a bot with no live destination works all the same, for its readers (task 27.2, 27.4): it has a digest whose owner's own chat is off, and readers
   * who may get its posts now. It is the rule by which a run starts, so what the cabinet shows of the next run follows it.
   */
  private async worksForReaders(botId: string, userId: string, offDigest: boolean): Promise<boolean> {
    return offDigest && (await this.readers.audienceOf(botId, userId)).readers.length > 0
  }

  async list(owner: BotOwner): Promise<BotOverview[]> {
    const now = this.clock.now()
    return Promise.all(
      (await this.repository.list(owner.id)).map(async (listed): Promise<BotOverview> => {
        if ('unreadable' in listed) return { ...listed, nextRunAt: null }
        const { times, timeZone, live, offDigest, ...summary } = listed
        const works =
          summary.state === BOT_STATE.Active &&
          (live || (await this.worksForReaders(summary.id, owner.id, offDigest === true)))
        return { ...summary, nextRunAt: works ? nextRunOf(times, timeZone, now) : null }
      })
    )
  }

  /** The newest version of a user's bot and its configuration; none for a bot that is gone. */
  async newestOf(userId: string, botId: string): Promise<Pick<StoredBot, 'version' | 'configuration'> | null> {
    const bot = await this.repository.find(userId, botId)
    return bot && { version: bot.version, configuration: bot.configuration }
  }

  /**
   * The time of a bot's next scheduled run; none for a paused bot, or one whose runs do not start: it has no live destination, unless its owner's own chat is
   * off and its readers get the posts (task 27.4). A guest of the bot is shown the next run without its readers (`readers` false): a time that came and went
   * with them would tell the guest that the bot has some.
   */
  async nextRunOf(bot: StoredBot, readers = true): Promise<Date | null> {
    if (bot.state !== BOT_STATE.Active) return null
    const { destinations } = bot.configuration
    const works =
      !noneLive(destinations) ||
      (readers && (await this.worksForReaders(bot.id, bot.userId, hasOffDigest(destinations))))
    return works ? nextRunOf(bot.configuration.schedule.times, bot.configuration.timeZone, this.clock.now()) : null
  }

  /** The name of a user's bot, for what tells of it; none for a bot that is gone. */
  async nameOf(userId: string, botId: string): Promise<string | undefined> {
    return (await this.repository.find(userId, botId))?.name
  }

  /** The time of a bot's first scheduled run after a moment; none for a paused or deleted bot. */
  async nextScheduledRunAfter(userId: string, botId: string, after: Date): Promise<Date | null> {
    const bot = await this.repository.find(userId, botId)
    return bot?.state === BOT_STATE.Active
      ? nextRunOf(bot.configuration.schedule.times, bot.configuration.timeZone, after)
      : null
  }

  /**
   * The retention period in force for each bot that deletes its posts: the one its newest configuration names, at most what its user's plan
   * allows now. A deleted bot keeps deleting its posts by the period it had.
   */
  async retentions(): Promise<BotRetention[]> {
    const allowed = new Map<string, Promise<Limit>>()
    const allowedTo = (userId: string): Promise<Limit> => {
      const days = allowed.get(userId) ?? this.limits.limitsOf(userId).then((limits) => limits.retentionDays)
      allowed.set(userId, days)
      return days
    }
    const kept = await this.repository.keptBots()
    return Promise.all(
      kept.map(async ({ botId, userId, days }) => ({ botId, days: atMost(days, await allowedTo(userId)) }))
    )
  }

  /** A new bot of the user, refused with the limit it would pass when their plan allows no such bot. */
  async create(
    owner: BotOwner,
    request: CreateBot
  ): Promise<Result<StoredBot, typeof BOT_FAILURE.InsecureFeed | LimitBreach>> {
    if (insecureFeedsOf(request.configuration.sources).length > 0) return failed(BOT_FAILURE.InsecureFeed)
    return this.add(owner, request, { starting: true })
  }

  /**
   * A new bot made as the copy of a public bot (task 25.6): paused, with the id the page chose for the press so that a second press of it finds the
   * bot made by the first, refused as a new bot is.
   */
  async createCopy(
    owner: BotOwner,
    id: string,
    request: CreateBot
  ): Promise<Result<StoredBot, typeof BOT_FAILURE.InsecureFeed | LimitBreach>> {
    if (insecureFeedsOf(request.configuration.sources).length > 0) return failed(BOT_FAILURE.InsecureFeed)
    return this.add(owner, request, { id, state: BOT_STATE.Paused })
  }

  private async add(
    owner: BotOwner,
    request: CreateBot,
    own: { readonly id?: string; readonly state?: StoredBot['state']; readonly starting?: boolean } = {}
  ): Promise<Result<StoredBot, LimitBreach>> {
    const limits = await this.limits.limitsOf(owner.id)
    const defaulted = withOwnerDefaults(request.configuration, owner)
    // An account whose language is no longer offered makes its bot in English, which every bot may be written in
    const language = offeredOrEnglish(defaulted.language)
    const starting =
      own.starting === true
        ? await this.withStartingSources(defaulted.sources, language)
        : { sources: defaulted.sources, entries: [] }
    // Whoever sends it, whatever it is (an idea, a copy, an import): the budget of each source of search is that of the bot's queries (I-256)
    const configuration = withSearchBudgetsOf({
      ...defaulted,
      language,
      sources: starting.sources,
      schedule: request.configuration.schedule ??
        (await this.newBotSchedule()) ?? { times: [...DEFAULT_SCHEDULE_TIMES] }
    })
    const limit = breachedLimit(configuration, limits, null)
    if (limit !== null) return failed({ limit })
    const at = this.clock.now()
    const bot: StoredBot = {
      id: own.id ?? this.newId(),
      userId: owner.id,
      name: request.name,
      state: own.state ?? BOT_STATE.Active,
      // Only an admin sets another group (record 0002); a user's bot starts in the default one
      runnerGroup: DEFAULT_RUNNER_GROUP,
      version: FIRST_VERSION,
      configuration,
      tokens: [],
      createdAt: at,
      updatedAt: at
    }
    if (!(await this.repository.create(bot, limits.bots, starting.entries))) return failed({ limit: LIMIT.Bots })
    await this.schedules.sync(bot.runnerGroup, bot.id, scheduleOf(bot))
    return succeeded(bot)
  }

  /**
   * The sources of a bot that is new, by the server and not by the page (28.7): a request that names none gets the search services that an admin chose, each as
   * the source of the bot's language, on or off (one that is off stands in the bot's card, switched off), read now, so a change works from the next bot, and then
   * the starter set of the bot's language (28.9), which is empty until an admin fills it: its feeds in the bot's configuration, its sites in the bot's set of the
   * library, each given at the start. A request that names sources keeps them, and so does a copy of a public bot, which never comes here.
   */
  private async withStartingSources(
    sources: BotConfiguration['sources'],
    language: BotLanguage
  ): Promise<{ readonly sources: BotConfiguration['sources']; readonly entries: readonly string[] }> {
    if (sources.sources.length > 0) return { sources, entries: [] }
    const services = { ...sources, sources: startingSearchSourcesOf(language, await this.newBotSearch()) }
    return withStarterSet(services, await this.starterSet(language))
  }

  /**
   * A copy of a user's bot under a new name, for `copier`: the owner themselves, or a guest who may see the bot (task 22.1). The same configuration, and none
   * of the tokens, keys, runs or posts; a bot of the copier's own, refused as a new bot is, by the copier's plan.
   */
  async duplicate(
    owner: BotOwner,
    botId: string,
    name: string,
    copier: BotOwner = owner,
    shape: (configuration: BotConfiguration) => Promise<BotConfiguration> = (configuration) =>
      Promise.resolve(configuration)
  ): Promise<Result<StoredBot, typeof BOT_FAILURE.NotFound | LimitBreach>> {
    const source = await this.read(owner, botId)
    if (!source.ok) return source
    // The copy has what its source has, an address over HTTP saved before the rule too
    return this.add(copier, { name, configuration: await shape(source.value.configuration) })
  }

  /** Changes the name of a bot of the user; a new name is a version of its own, with the settings it had (I-202). */
  async rename(owner: BotOwner, botId: string, name: string): Promise<Result<StoredBot, typeof BOT_FAILURE.NotFound>> {
    const bot = UUID.test(botId)
      ? await this.repository.rename(owner.id, botId, name, this.clock.now(), actorOf(owner))
      : null
    return bot === null ? failed(BOT_FAILURE.NotFound) : succeeded(bot)
  }

  async read(owner: Pick<BotOwner, 'id'>, botId: string): Promise<Result<StoredBot, typeof BOT_FAILURE.NotFound>> {
    const bot = UUID.test(botId) ? await this.repository.find(owner.id, botId) : null
    return bot === null ? failed(BOT_FAILURE.NotFound) : succeeded(bot)
  }

  /**
   * Saves settings as the bot's next version (and its name, when the request has one). A save of what the bot has makes no version. A save over a version
   * that only the service's own versions have passed holds (I-202): the sources that the runs found never stand in the user's way.
   */
  async update(
    owner: Pick<BotOwner, 'id' | 'by' | 'botAccess'>,
    botId: string,
    request: UpdateBot,
    options: {
      /** The revision of the draft that this save publishes, which goes in the same transaction. */
      readonly draftRevision?: number
      /** Who saves: the user by default; an admin who acts in the user's name says so. */
      readonly author?: VersionAuthor
      /** A change of the bot's uses of the library that is saved with the settings, in one version (a private feed and its use, I-207). */
      readonly uses?: UsesChange
    } = {}
  ): Promise<Result<StoredBot, BotFailure | LimitBreach>> {
    if (!UUID.test(botId)) return failed(BOT_FAILURE.NotFound)
    const current = await this.repository.find(owner.id, botId)
    if (current === null) return failed(BOT_FAILURE.NotFound)
    // Whoever saves it (the editor, a restored version, a library, an admin), the budget of each source of search is that of the queries (I-256)
    const configuration = withSearchBudgetsOf(request.configuration)
    // A bot saved before the rule keeps its addresses over HTTP and is saved as any other; only a new one is refused
    const kept = new Set(insecureFeedsOf(current.configuration.sources))
    if (insecureFeedsOf(configuration.sources).some((address) => !kept.has(address))) {
      return failed(BOT_FAILURE.InsecureFeed)
    }
    // An editor changes what is posted, not where (task 22.1); a manager moves the channels, but the digest, which goes to the owner's own chat, stays the owner's (I-233)
    const access = owner.botAccess ?? BOT_ACCESS.Owner
    if (
      access !== BOT_ACCESS.Owner &&
      channelsChanged(
        current.configuration,
        configuration,
        access === BOT_ACCESS.Manager ? ({ network }) => network === NETWORK.Digest : undefined
      )
    ) {
      return failed(BOT_FAILURE.ChannelsOwnerOnly)
    }
    const limit = breachedLimit(configuration, await this.limits.limitsOf(owner.id), current.configuration)
    if (limit !== null) return failed({ limit })
    const saved = await this.repository.saveVersion(owner.id, botId, {
      ...request,
      configuration,
      at: this.clock.now(),
      author: options.author ?? VERSION_AUTHOR.User,
      authorUserId: actorOf(owner),
      draftRevision: options.draftRevision,
      uses: options.uses
    })
    if (typeof saved === 'string') return failed(saved)
    await this.schedules.sync(saved.runnerGroup, botId, scheduleOf(saved))
    return succeeded(saved)
  }

  async delete(owner: BotOwner, botId: string): Promise<Result<true, typeof BOT_FAILURE.NotFound>> {
    const bot = UUID.test(botId) ? await this.repository.find(owner.id, botId) : null
    if (bot === null || !(await this.repository.delete(owner.id, botId, this.clock.now()))) {
      return failed(BOT_FAILURE.NotFound)
    }
    await this.schedules.sync(bot.runnerGroup, botId, null)
    return succeeded(true)
  }

  /**
   * Moves a bot of any user to a runner group (task 13.12): the runs it will start are taken by that group's runners, and its schedule moves
   * with it. A run already started keeps the group it began in (record 0002). Nothing when there is no such bot.
   */
  async moveToGroup(
    botId: string,
    group: string
  ): Promise<Result<{ readonly bot: StoredBot; readonly before: string }, typeof BOT_FAILURE.NotFound>> {
    const moved = UUID.test(botId) ? await this.repository.setRunnerGroup(botId, group, this.clock.now()) : null
    if (moved === null) return failed(BOT_FAILURE.NotFound)
    if (moved.before !== group) {
      await this.schedules.sync(moved.before, botId, null)
      await this.schedules.sync(group, botId, scheduleOf(moved.bot))
    }
    return succeeded(moved)
  }

  /** Pauses a bot of the user: its schedule stops. */
  async pause(owner: BotOwner, botId: string): Promise<Result<StoredBot, typeof BOT_FAILURE.NotFound>> {
    // A bot the plan paused stays as it is: its pause is the plan's, and it comes back by the choice (task 17.9)
    const bot = UUID.test(botId) ? await this.repository.find(owner.id, botId) : null
    if (bot?.state === BOT_STATE.Paused && bot.pauseReason === PAUSE_REASON.Plan) return succeeded(bot)
    return this.setState(owner.id, botId, BOT_STATE.Paused, PAUSE_REASON.User)
  }

  /**
   * Resumes a bot of the user, whoever paused it, but one that their plan paused: that one comes back by the user's choice of what stays active, or by itself
   * when the plan allows it (task 17.9), so that a press never holds more than the plan does. An admin resumes it all the same (`byAdmin`).
   */
  async resume(
    owner: BotOwner,
    botId: string,
    byAdmin = false
  ): Promise<Result<StoredBot, typeof BOT_FAILURE.NotFound | typeof BOT_FAILURE.PausedByPlan>> {
    const bot = !byAdmin && UUID.test(botId) ? await this.repository.find(owner.id, botId) : null
    if (bot?.pauseReason === PAUSE_REASON.Plan && bot.state === BOT_STATE.Paused)
      return failed(BOT_FAILURE.PausedByPlan)
    return this.setState(owner.id, botId, BOT_STATE.Active, null)
  }

  /** Pauses a bot whose scheduled runs keep failing (the product's bots, The runs); its user resumes it. */
  async pauseForFailures(botId: string): Promise<void> {
    await this.setState(null, botId, BOT_STATE.Paused, PAUSE_REASON.Failures)
  }

  /** Pauses a bot whose digest has no private chat to go to (task 21.13); its user's joining of the chat resumes it. */
  async pauseWithoutChat(botId: string): Promise<void> {
    await this.setState(null, botId, BOT_STATE.Paused, PAUSE_REASON.NoChat)
  }

  /** Resumes a bot that was paused for want of a chat, as the service does. */
  async resumeWithChat(botId: string): Promise<void> {
    await this.setState(null, botId, BOT_STATE.Active, null)
  }

  /**
   * Mirrors one bot's schedule in the queue after its state was changed in the store by another module (the block of its user, I-66): a
   * paused bot has none. Nothing when the user has no such bot.
   */
  async syncSchedule(userId: string, botId: string): Promise<void> {
    const bot = UUID.test(botId) ? await this.repository.find(userId, botId) : null
    if (bot !== null) await this.schedules.sync(bot.runnerGroup, botId, scheduleOf(bot))
  }

  /** Mirrors every active bot's schedule in the queue: the API does it at its start. */
  async reconcileSchedules(): Promise<void> {
    await this.schedules.reconcile(await this.repository.activeSchedules())
  }

  /**
   * Takes the sources that the bot's set of the library holds now into its first version (`into: 'first'`: a copy of a public bot, a duplicate), or into its
   * newest one (`into: 'newest'`): they are the sources it was made with and no change of it, so they make no version of their own (I-202). Every change of
   * the sources after that is one version made by `changeSources`.
   */
  recordSources(
    botId: string,
    author: VersionAuthor,
    options: { readonly into: 'first' | 'newest'; readonly authorUserId?: string }
  ): Promise<boolean> {
    return UUID.test(botId)
      ? this.repository.recordSources(botId, { author, at: this.clock.now(), ...options })
      : Promise.resolve(false)
  }

  /**
   * Changes the uses of the bot's set of the library, and writes the version that this makes, in one transaction under the hold of the bot's row (I-207):
   * every change of the sources is one version, by the one who made it (the user, or the service for the sites that one run found). False for a bot that
   * is gone, or when the change changes no source.
   */
  changeSources(botId: string, author: VersionAuthor, uses: UsesChange, authorUserId?: string): Promise<boolean> {
    return UUID.test(botId)
      ? this.repository.changeSources(botId, { author, authorUserId, at: this.clock.now(), uses })
      : Promise.resolve(false)
  }

  /** The newest versions of a user's bot that the service made by itself because its sources changed; none for a bot that is gone (I-202). */
  async automaticSources(owner: Pick<BotOwner, 'id'>, botId: string): Promise<AutomaticSources | null> {
    const bot = UUID.test(botId) ? await this.repository.find(owner.id, botId) : null
    if (bot === null) return null
    const versions = await this.repository.automaticVersions(botId, AUTOMATIC_VERSIONS_SHOWN)
    return {
      changes: versions.map(({ version, at, change }) => ({
        version,
        at: at.toISOString(),
        added: change.added.map(({ kind, address, runId }) => ({ kind, address, runId })),
        removed: change.removed.map(({ kind, address }) => ({ kind, address }))
      }))
    }
  }

  /** Whether what was read of a bot at `version` still holds: it is the bot's newest, or only versions came after it that the service made or that changed nothing of the settings (I-202). */
  async holds(bot: Pick<StoredBot, 'id' | 'version'>, version: number): Promise<boolean> {
    return (
      version === bot.version ||
      (version < bot.version && (await this.repository.settingsUnchangedSince(bot.id, version)))
    )
  }

  /**
   * Whether every change of a bot since a version is automatic, that is, every version after it was made by the service by itself; the version itself
   * counts as no change. A bot that is gone has none (I-203 asks it to tell whether a public snapshot may follow the bot by itself).
   */
  onlyAutomaticSince(botId: string, version: number): Promise<boolean> {
    return UUID.test(botId) ? this.repository.onlyAutomaticSince(botId, version) : Promise.resolve(false)
  }

  /** The version of a bot's configuration that a run took at its start (record 0002, rule 4). */
  configurationOf(botId: string, version: number): Promise<BotConfiguration | null> {
    return this.repository.configurationOf(botId, version)
  }

  /**
   * The configuration a run searches and writes by: the version it took, without the topics and the fixed items that the user's plan leaves out for now
   * (task 17.9). The settings keep them, so they run again when the plan allows it.
   */
  async configurationToRun(botId: string, version: number, runBeganAt: Date): Promise<BotConfiguration | null> {
    const configuration = await this.repository.configurationOf(botId, version)
    return configuration && withoutRests(configuration, await this.repository.restsOf(botId, runBeganAt))
  }

  private async setState(
    userId: string | null,
    botId: string,
    state: StoredBot['state'],
    pauseReason: PauseReason | null
  ): Promise<Result<StoredBot, typeof BOT_FAILURE.NotFound>> {
    const bot = UUID.test(botId)
      ? await this.repository.setState(userId, botId, { state, pauseReason, at: this.clock.now() })
      : null
    if (bot === null) return failed(BOT_FAILURE.NotFound)
    await this.schedules.sync(bot.runnerGroup, botId, scheduleOf(bot))
    return succeeded(bot)
  }
}
