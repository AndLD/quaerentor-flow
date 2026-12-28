import { USER_ACCESS } from '../../accounts/index.js'
import type { Database } from '../../database/index.js'
import type { BotGuestRepository, BotStanding } from '../application/bot-guests.js'
import { BOT_ACCESS, type GuestAccess, guestAccessOf } from '../../bot-access/index.js'

export class PrismaBotGuestRepository implements BotGuestRepository {
  constructor(private readonly database: Database) {}

  async standingOf(userId: string, botId: string): Promise<BotStanding | null> {
    const bot = await this.database.bot.findFirst({
      where: { id: botId, deletedAt: null },
      select: {
        userId: true,
        user: { select: { language: true, timeZone: true, access: true, deletion: { select: { userId: true } } } },
        // A guest above the owner's limit of guests has no access for now (task 22.5): the bot is not there for them, with no reason given
        guests: { where: { userId, restsSince: null }, select: { access: true } }
      }
    })
    if (bot === null) return null
    const owner = {
      botId,
      ownerId: bot.userId,
      ownerLanguage: bot.user.language,
      ownerTimeZone: bot.user.timeZone
    }
    if (bot.userId === userId) return { ...owner, access: BOT_ACCESS.Owner }
    // A guest has no more than the owner has: the bot of a user who is blocked, or whose account is being deleted, is shut to them
    if (bot.user.access !== USER_ACCESS.Active || bot.user.deletion !== null) return null
    const [guest] = bot.guests
    return guest === undefined ? null : { ...owner, access: guestAccessOf(guest.access) }
  }

  async grant(botId: string, userId: string, access: GuestAccess, grantedBy: string, at: Date): Promise<void> {
    await this.database.botGuest.upsert({
      where: { botId_userId: { botId, userId } },
      create: { botId, userId, access, grantedBy, createdAt: at, updatedAt: at },
      update: { access, updatedAt: at }
    })
  }

  async end(botId: string, userId: string): Promise<boolean> {
    const { count } = await this.database.botGuest.deleteMany({ where: { botId, userId } })
    return count === 1
  }
}
