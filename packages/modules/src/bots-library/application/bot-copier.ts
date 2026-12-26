import { COPY_LIMIT, type CopiedBot, type CopyCheck, type CopyLimit, VERSION_AUTHOR } from '@quaerentor/contracts'
import { type Clock, failed, type Limit, type Result, succeeded } from '@quaerentor/kernel'
import { randomUUID } from 'node:crypto'
import type { BotOwner, Bots, LimitBreach } from '../../bots/index.js'
import type { CopiedSources } from '../../library/index.js'
import { exceeds, type UserLimits } from '../../plans/index.js'
import type { BotsLibrary } from './bots-library.js'
import { copiedBotOf } from './copy-configuration.js'
import type { CopyStore } from './copy-store.js'

/** The token of `BotCopier` among the providers. */
export const BOT_COPIER = Symbol('BotCopier')

/** Why a public bot was not copied. */
export const COPY_FAILURE = {
  /** The bot is not public, or never was: a bot that stopped being public while the page was open answers as one that does not exist. */
  NotFound: 'not-found',
  /** The bot is the user's own: the cabinet copies it. */
  Own: 'own',
  /** What the public sees of the bot does not make a bot that is valid. */
  NotCopyable: 'not-copyable'
} as const
export type CopyFailure = (typeof COPY_FAILURE)[keyof typeof COPY_FAILURE] | LimitBreach

type Breach = CopyCheck['breaches'][number]

const breachOf = (limit: CopyLimit, needed: number, allowed: Limit): Breach | null =>
  exceeds(needed, allowed) ? { limit, needed, allowed } : null

/**
 * The copy of a public bot to a user's own account (task 25.6, I-193). The copy is built from the public view (`publicBotOf`) and from nothing else, so that
 * what the page does not show cannot be copied; it is the user's own paused bot with the whole configuration of the page, no channel, no key and no value
 * of a secret, which their plan counts, and it keeps where it came from: the record that the counts of copies read. The bot is read again at each press, so one that stopped being public meanwhile is not found.
 */
export class BotCopier {
  constructor(
    private readonly library: Pick<BotsLibrary, 'publicBot'>,
    private readonly bots: Pick<Bots, 'createCopy' | 'read' | 'recordSources'>,
    private readonly limits: Pick<UserLimits, 'usageOf'>,
    private readonly sources: Pick<CopiedSources, 'entriesOf' | 'attach'>,
    private readonly store: CopyStore,
    private readonly clock: Clock,
    private readonly newId: () => string = randomUUID
  ) {}

  /** What the user is told before they copy: whether the copy fits the limits of their plan, and which limit it would pass. Nothing for a bot that is not public. */
  async check(userId: string, botId: string): Promise<CopyCheck | null> {
    const bot = await this.library.publicBot(botId)
    if (bot === null) return null
    const [owner, usage] = await Promise.all([this.store.ownerOf(botId), this.limits.usageOf(userId)])
    // The copy has the whole configuration of the bot, so every limit that a configuration can pass is checked: the bots, and the topics, the fixed items and the retention
    const { topics, retention } = bot.settings
    const breaches = [
      breachOf(COPY_LIMIT.Bots, usage.botsUsed + 1, usage.limits.bots),
      breachOf(COPY_LIMIT.TopicsPerBot, topics.length, usage.limits.topicsPerBot),
      breachOf(
        COPY_LIMIT.FixedItemsPerBot,
        topics.reduce((sum, { fixedItems }) => sum + fixedItems.length, 0),
        usage.limits.fixedItemsPerBot
      ),
      breachOf(COPY_LIMIT.RetentionDays, retention.enabled ? retention.days : 0, usage.limits.retentionDays)
    ].filter((breach): breach is Breach => breach !== null)
    return {
      name: bot.name,
      own: owner === userId,
      fits: breaches.length === 0,
      breaches,
      secrets: bot.settings.secrets
    }
  }

  /**
   * Copies a public bot. `copyId` is the new bot's id, made by the page once for its button: a second press with it finds the bot that the first made and
   * makes no other, so two presses at once are one copy. A press that the plan refuses makes nothing.
   */
  async copy(owner: BotOwner, botId: string, copyId?: string): Promise<Result<CopiedBot, CopyFailure>> {
    const bot = await this.library.publicBot(botId)
    if (bot === null) return failed(COPY_FAILURE.NotFound)
    if ((await this.store.ownerOf(botId)) === owner.id) return failed(COPY_FAILURE.Own)
    const id = copyId ?? this.newId()
    const entries = await this.sources.entriesOf(bot.settings.sources)
    const request = copiedBotOf(bot)
    if (request === null) return failed(COPY_FAILURE.NotCopyable)
    const made = await this.made(owner, id, () => this.bots.createCopy(owner, id, request))
    if (!made.ok) return made
    const at = this.clock.now()
    // All three are idempotent: a press that finds the first one's bot finishes what the first did not. The copy is recorded first, so that
    // the sources it took are never counted as a choice of its own (I-206), whatever fails after it
    await this.store.record({ copyBotId: id, sourceBotId: botId, userId: owner.id, createdAt: at })
    await this.sources.attach(id, entries, at)
    // The sites that the copy took are in its first version (I-202)
    await this.bots.recordSources(id, VERSION_AUTHOR.User, { into: 'first' })
    return succeeded({ botId: id })
  }

  /** The new bot, or the one that an earlier press of the same button made: the user's bot of this id is the copy. */
  private async made(
    owner: BotOwner,
    id: string,
    create: () => ReturnType<Bots['createCopy']>
  ): Promise<Result<true, CopyFailure>> {
    if ((await this.bots.read(owner, id)).ok) return succeeded(true)
    try {
      const created = await create()
      if (created.ok) return succeeded(true)
      // A second press that came while the first made the bot is refused by the count of bots, though it has nothing to add
      if ((await this.bots.read(owner, id)).ok) return succeeded(true)
      return typeof created.error === 'object' ? failed(created.error) : failed(COPY_FAILURE.NotCopyable)
    } catch (error) {
      // The same id twice at once: the other press made the bot, and the second insert met it
      if ((await this.bots.read(owner, id)).ok) return succeeded(true)
      throw error
    }
  }
}
