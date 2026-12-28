import { type Clock, NOTIFICATION_KIND, type Notifier, type Logger } from '@quaerentor/kernel'
import type { BotGifting, GiftKind, ManagerAct, ManagerNoticing } from '../../bot-access/index.js'
import { labelOf } from './person-label.js'

/** The manager of a bot, as the notice to its owner needs them. */
export interface ManagerRow {
  readonly ownerId: string
  readonly botName: string
  readonly name: string | null
  readonly email: string | null
}

/** What a guest gave to a bot, as the owner's list needs it; the giver's name is none once their account is erased. */
export interface GiftRow {
  readonly kind: string
  readonly ref: string
  readonly givenBy: string | null
  readonly name: string | null
  readonly email: string | null
  readonly givenAt: Date
}

/** What the manager notices and the gifts keep. */
export interface ManagerStore {
  /** The manager of a live bot, whose access does not rest; nothing for anyone else. */
  managerOf(botId: string, userId: string): Promise<ManagerRow | null>
  giftsOf(botId: string): Promise<readonly GiftRow[]>
  /** Keeps who gave the secret, in place of the earlier one; nothing is kept when the owner gave it (`by` is null), and an earlier note is cleared. */
  keepGift(botId: string, kind: GiftKind, ref: string, by: string | null, at: Date): Promise<void>
  dropGift(botId: string, kind: GiftKind, ref: string): Promise<void>
}

/**
 * Tells the owner of a bot at once what its manager did, with who did it and never a value (task I-233). The manager is read at the moment, so the one whose access
 * has ended, or who is not a manager, is told of to nobody. A notice that fails is logged by the notifier and never undoes the act.
 */
export class ManagerNotices implements ManagerNoticing {
  constructor(
    private readonly store: ManagerStore,
    private readonly notifier: Pick<Notifier, 'tell'>,
    private readonly clock: Clock,
    private readonly log: Pick<Logger, 'warn'>
  ) {}

  async holds(by: string, botId: string): Promise<boolean> {
    return (await this.store.managerOf(botId, by)) !== null
  }

  async told(by: string, botId: string, acts: readonly ManagerAct[]): Promise<void> {
    if (acts.length === 0) return
    try {
      const manager = await this.store.managerOf(botId, by)
      if (manager === null) return
      const at = String(this.clock.now().getTime())
      for (const act of [...new Set(acts)]) {
        await this.notifier.tell(manager.ownerId, {
          kind: NOTIFICATION_KIND.BotManagerActed,
          params: { botId, botName: manager.botName, who: labelOf(manager), act },
          key: `manager-${botId}-${by}-${act}-${at}`
        })
      }
    } catch (error) {
      this.log.warn({ err: error, botId }, 'the owner could not be told what a manager did')
    }
  }
}

/** Who gave what to a bot (task I-233). */
export class BotGifts implements BotGifting {
  constructor(
    private readonly store: ManagerStore,
    private readonly clock: Clock,
    private readonly log: Pick<Logger, 'warn'>
  ) {}

  /** A note that cannot be kept is logged and never undoes the act of the one who gave. */
  async given(botId: string, kind: GiftKind, ref: string, by: string | null): Promise<void> {
    try {
      await this.store.keepGift(botId, kind, ref, by, this.clock.now())
    } catch (error) {
      this.log.warn({ err: error, botId, kind }, 'the note of who gave a secret could not be kept')
    }
  }

  async taken(botId: string, kind: GiftKind, ref: string): Promise<void> {
    try {
      await this.store.dropGift(botId, kind, ref)
    } catch (error) {
      this.log.warn({ err: error, botId, kind }, 'the note of who gave a secret could not be dropped')
    }
  }

  /** What guests gave to the bot, each with its giver's name or masked address, or none for a giver whose account is erased. */
  async of(botId: string): Promise<readonly { kind: string; ref: string; by: string | null; at: Date }[]> {
    return (await this.store.giftsOf(botId)).map((gift) => ({
      kind: gift.kind,
      ref: gift.ref,
      by: gift.givenBy === null ? null : labelOf(gift),
      at: gift.givenAt
    }))
  }
}
