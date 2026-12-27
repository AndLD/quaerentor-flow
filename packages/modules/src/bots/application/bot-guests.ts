import { allows, BOT_ACCESS, type BotAccess, type BotNeed, type GuestAccess } from '../../bot-access/index.js'

/** What a signed-in person is to a bot, with what its owner's side of the request needs: the owner's id and the defaults of the owner's new bots. */
export interface BotStanding {
  readonly botId: string
  readonly access: BotAccess
  readonly ownerId: string
  readonly ownerLanguage: string
  readonly ownerTimeZone: string
}

/** The store of the guests of the bots. */
export interface BotGuestRepository {
  /**
   * What the user is to a bot that is not deleted: its owner, a guest, or nothing. Read from the store at each call, so that an access that ends holds
   * at once.
   */
  standingOf(userId: string, botId: string): Promise<BotStanding | null>
  /** Gives the user the access (or changes it); the one who gave it is kept. */
  grant(botId: string, userId: string, access: GuestAccess, grantedBy: string, at: Date): Promise<void>
  /** Ends the access of the user to the bot; false when they had none. */
  end(botId: string, userId: string): Promise<boolean>
}

/** The token of `BotGuests` among the providers. */
export const BOT_GUESTS = Symbol('BotGuests')

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The refusal of a need: the bot is not the person's (the same answer as for a bot that does not exist), or it is and the access is less than the need. */
export const STANDING_REFUSAL = { NoSuchBot: 'no-such-bot', NotEnough: 'not-enough' } as const
export type StandingRefusal = (typeof STANDING_REFUSAL)[keyof typeof STANDING_REFUSAL]

/**
 * The guests of the bots, and the one rule that answers what a person may do with a bot: own it, edit it, see it, or nothing (task 22.1). The API's guard asks it
 * at every request of a bot, so that nothing is remembered between two.
 */
export class BotGuests {
  constructor(
    private readonly repository: BotGuestRepository,
    private readonly now: () => Date = () => new Date()
  ) {}

  /** What the user is to the bot, or nothing for a bot that is not theirs to see (or not there). */
  standingOf(userId: string, botId: string): Promise<BotStanding | null> {
    return UUID.test(botId) ? this.repository.standingOf(userId, botId) : Promise.resolve(null)
  }

  /** Whether the standing meets the need, or why not. */
  judge(standing: BotStanding | null, need: Exclude<BotNeed, 'library'>): StandingRefusal | null {
    if (standing === null) return STANDING_REFUSAL.NoSuchBot
    return allows(standing.access, need) ? null : STANDING_REFUSAL.NotEnough
  }

  /** Gives a person access to a bot; the owner is never a guest of their own bot. */
  async grant(botId: string, userId: string, access: GuestAccess, grantedBy: string): Promise<boolean> {
    const standing = await this.standingOf(grantedBy, botId)
    if (standing?.access !== BOT_ACCESS.Owner || standing.ownerId === userId) return false
    await this.repository.grant(botId, userId, access, grantedBy, this.now())
    return true
  }

  /** Ends the access of a guest. */
  end(botId: string, userId: string): Promise<boolean> {
    return UUID.test(botId) ? this.repository.end(botId, userId) : Promise.resolve(false)
  }
}
