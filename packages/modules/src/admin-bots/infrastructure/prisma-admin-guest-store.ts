import type { AdminGuest, AdminSharedBot } from '@quaerentor/contracts'
import { guestAccessOf } from '../../bot-access/index.js'
import type { Database } from '../../database/index.js'
import type { AdminGuestStore } from '../application/admin-guests.js'

export class PrismaAdminGuestStore implements AdminGuestStore {
  constructor(private readonly database: Database) {}

  async guestsOf(botId: string): Promise<readonly AdminGuest[] | null> {
    const bot = await this.database.bot.findFirst({ where: { id: botId, deletedAt: null }, select: { id: true } })
    if (bot === null) return null
    const rows = await this.database.botGuest.findMany({
      where: { botId },
      select: {
        userId: true,
        access: true,
        createdAt: true,
        restsSince: true,
        user: { select: { name: true, email: true } }
      },
      orderBy: [{ createdAt: 'asc' }, { userId: 'asc' }]
    })
    return rows.map((row) => ({
      userId: row.userId,
      name: row.user.name,
      email: row.user.email,
      access: guestAccessOf(row.access),
      since: row.createdAt.toISOString(),
      resting: row.restsSince !== null
    }))
  }

  async sharedWith(userId: string): Promise<readonly AdminSharedBot[] | null> {
    const user = await this.database.user.findUnique({ where: { id: userId }, select: { id: true } })
    if (user === null) return null
    const rows = await this.database.botGuest.findMany({
      where: { userId, bot: { deletedAt: null } },
      select: {
        botId: true,
        access: true,
        createdAt: true,
        restsSince: true,
        bot: { select: { name: true, userId: true, user: { select: { name: true, email: true } } } }
      },
      orderBy: [{ createdAt: 'desc' }, { botId: 'asc' }]
    })
    return rows.map((row) => ({
      botId: row.botId,
      botName: row.bot.name,
      ownerId: row.bot.userId,
      ownerName: row.bot.user.name,
      ownerEmail: row.bot.user.email,
      access: guestAccessOf(row.access),
      since: row.createdAt.toISOString(),
      resting: row.restsSince !== null
    }))
  }
}
