import { type Clock, type Logger, NOTIFICATION_KIND, type Notifier } from '@quaerentor/kernel'
import type { UserLimits } from '../../plans/index.js'
import type { InvitationStore } from './invitation-store.js'

export const GUEST_ROOM = Symbol('GuestRoom')

/** How many times a limit that kept changing is applied again at most. */
const MOST_PASSES = 3

/** What a guest is told of the room of a bot: their access rests, or it is back. */
export const ROOM_CHANGE = { Resting: 'resting', Restored: 'restored' } as const

/**
 * The guests of a bot above their owner's limit of guests (task 22.5). When an owner's plan or limit is smaller than the guests of a bot, the ones who got the access
 * first keep it, as many as the limit says, and the others rest: the row stays, the access does not hold (the one rule of 22.1 reads the mark), and they are told.
 * When there is room again, by a bigger plan, a higher limit or a guest who left, the oldest of those who rest have it back. It is applied to every owner by the
 * hourly upkeep and to one owner where a limit of theirs changes.
 */
export class GuestRoom {
  constructor(
    private readonly store: Pick<InvitationStore, 'ownersWithGuests' | 'guestsOfOwner' | 'markResting' | 'markRoom'>,
    private readonly limits: Pick<UserLimits, 'limitsOf'>,
    private readonly notifier: Notifier,
    private readonly clock: Clock,
    private readonly log: Logger
  ) {}

  /** Applies the limits of every owner who has guests; how many guests changed. */
  async applyToAll(): Promise<number> {
    let changed = 0
    for (const ownerId of await this.store.ownersWithGuests()) {
      try {
        changed += await this.applyTo(ownerId)
      } catch (error) {
        // One owner's failure leaves the others' alone; the next pass tries it again
        this.log.error({ error }, 'the guests of an owner were not brought within their limit')
      }
    }
    return changed
  }

  /** Applies the owner's limit of guests to each of their bots; how many guests changed. */
  async applyTo(ownerId: string): Promise<number> {
    let changed = 0
    // A limit that changed while the guests were placed is applied again, so that the last word is the latest limit
    for (let pass = 0; pass < MOST_PASSES; pass++) {
      const { guestsPerBot } = await this.limits.limitsOf(ownerId)
      changed += await this.place(ownerId, guestsPerBot)
      if ((await this.limits.limitsOf(ownerId)).guestsPerBot === guestsPerBot) break
    }
    return changed
  }

  private async place(ownerId: string, guestsPerBot: number): Promise<number> {
    const placed = new Map<string, number>()
    let changed = 0
    for (const guest of await this.store.guestsOfOwner(ownerId)) {
      const place = (placed.get(guest.botId) ?? 0) + 1
      placed.set(guest.botId, place)
      const rests = place > guestsPerBot
      if (rests === (guest.restsSince !== null)) continue
      const moved = rests
        ? await this.store.markResting(guest.botId, guest.userId, this.clock.now())
        : await this.store.markRoom(guest.botId, guest.userId)
      if (!moved) continue
      changed += 1
      await this.tell(
        guest.userId,
        guest.botId,
        guest.botName,
        rests ? ROOM_CHANGE.Resting : ROOM_CHANGE.Restored,
        guest.access
      )
    }
    return changed
  }

  // A notification that fails does not undo the change: the notifier logs it
  private async tell(userId: string, botId: string, botName: string, change: string, access: string): Promise<void> {
    try {
      await this.notifier.tell(userId, {
        kind: NOTIFICATION_KIND.BotAccessChanged,
        params: { botId, botName, change, access },
        key: `access-${botId}-${userId}-${change}-${String(this.clock.now().getTime())}`
      })
    } catch (error) {
      this.log.error({ error }, 'a notification of sharing was not told')
    }
  }
}
