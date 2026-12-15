import {
  BOT_STATE,
  type BotConfiguration,
  type CreateBot,
  PAUSE_REASON,
  type PauseReason,
  type UpdateBot
} from '@quaerentor/contracts'
import { type Clock, DEFAULT_RUNNER_GROUP, failed, type Result, succeeded } from '@quaerentor/kernel'
import { LIMIT, breachedLimit, type Limits } from '../../plans/index.js'
import { FIRST_VERSION, type OwnerDefaults, withOwnerDefaults } from '../domain/bot-version.js'
import type { BotRepository } from './bot-repository.js'
import type { BotSchedules, ScheduledBot } from './bot-schedules.js'
import { BOT_FAILURE, type BotFailure, type BotSummary, type LimitBreach, type StoredBot } from './stored-bot.js'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The owner of a request: the signed-in user. */
export interface BotOwner extends OwnerDefaults {
  readonly id: string
}

/** The limits of a user's plan, as the bots read them (the plans module's `UserLimits`). */
export interface BotLimits {
  limitsOf(userId: string): Promise<Limits>
}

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
    private readonly limits: BotLimits
  ) {}

  list(owner: BotOwner): Promise<BotSummary[]> {
    return this.repository.list(owner.id)
  }

  /** A new bot of the user, refused with the limit it would pass when their plan allows no such bot. */
  async create(owner: BotOwner, request: CreateBot): Promise<Result<StoredBot, LimitBreach>> {
    const limits = await this.limits.limitsOf(owner.id)
    const configuration = withOwnerDefaults(request.configuration, owner)
    const limit = breachedLimit(configuration, limits, null)
    if (limit !== null) return failed({ limit })
    const at = this.clock.now()
    const bot: StoredBot = {
      id: this.newId(),
      userId: owner.id,
      name: request.name,
      state: BOT_STATE.Active,
      // Only an admin sets another group (record 0002); a user's bot starts in the default one
      runnerGroup: DEFAULT_RUNNER_GROUP,
      version: FIRST_VERSION,
      configuration,
      tokens: [],
      createdAt: at,
      updatedAt: at
    }
    if (!(await this.repository.create(bot, limits.bots))) return failed({ limit: LIMIT.Bots })
    await this.schedules.sync(bot.runnerGroup, bot.id, scheduleOf(bot))
    return succeeded(bot)
  }

  async read(owner: BotOwner, botId: string): Promise<Result<StoredBot, typeof BOT_FAILURE.NotFound>> {
    const bot = UUID.test(botId) ? await this.repository.find(owner.id, botId) : null
    return bot === null ? failed(BOT_FAILURE.NotFound) : succeeded(bot)
  }

  async update(
    owner: BotOwner,
    botId: string,
    request: UpdateBot
  ): Promise<Result<StoredBot, BotFailure | LimitBreach>> {
    if (!UUID.test(botId)) return failed(BOT_FAILURE.NotFound)
    const current = await this.repository.find(owner.id, botId)
    if (current === null) return failed(BOT_FAILURE.NotFound)
    const limit = breachedLimit(request.configuration, await this.limits.limitsOf(owner.id), current.configuration)
    if (limit !== null) return failed({ limit })
    const saved = await this.repository.saveVersion(owner.id, botId, { ...request, at: this.clock.now() })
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

  /** Pauses a bot of the user: its schedule stops. */
  pause(owner: BotOwner, botId: string): Promise<Result<StoredBot, typeof BOT_FAILURE.NotFound>> {
    return this.setState(owner.id, botId, BOT_STATE.Paused, PAUSE_REASON.User)
  }

  /** Resumes a bot of the user, whoever paused it. */
  resume(owner: BotOwner, botId: string): Promise<Result<StoredBot, typeof BOT_FAILURE.NotFound>> {
    return this.setState(owner.id, botId, BOT_STATE.Active, null)
  }

  /** Pauses a bot whose scheduled runs keep failing (the product's bots, The runs); its user resumes it. */
  async pauseForFailures(botId: string): Promise<void> {
    await this.setState(null, botId, BOT_STATE.Paused, PAUSE_REASON.Failures)
  }

  /** Mirrors every active bot's schedule in the queue: the API does it at its start. */
  async reconcileSchedules(): Promise<void> {
    await this.schedules.reconcile(await this.repository.activeSchedules())
  }

  /** The version of a bot's configuration that a run took at its start (record 0002, rule 4). */
  configurationOf(botId: string, version: number): Promise<BotConfiguration | null> {
    return this.repository.configurationOf(botId, version)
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
