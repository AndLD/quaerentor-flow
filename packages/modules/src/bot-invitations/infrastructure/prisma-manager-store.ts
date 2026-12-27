import { BOT_ACCESS, type GiftKind } from '../../bot-access/index.js'
import type { Database } from '../../database/index.js'
import type { GiftRow, ManagerRow, ManagerStore } from '../application/manager-notices.js'

export class PrismaManagerStore implements ManagerStore {
  constructor(private readonly database: Database) {}

  async managerOf(botId: string, userId: string): Promise<ManagerRow | null> {
    const guest = await this.database.botGuest.findFirst({
      where: { botId, userId, access: BOT_ACCESS.Manager, restsSince: null, bot: { deletedAt: null } },
      select: { user: { select: { name: true, email: true } }, bot: { select: { name: true, userId: true } } }
    })
    return guest === null
      ? null
      : { ownerId: guest.bot.userId, botName: guest.bot.name, name: guest.user.name, email: guest.user.email }
  }

  async giftsOf(botId: string): Promise<readonly GiftRow[]> {
    const gifts = await this.database.botGift.findMany({
      where: { botId },
      orderBy: [{ givenAt: 'asc' }, { ref: 'asc' }],
      select: { kind: true, ref: true, givenBy: true, givenAt: true, giver: { select: { name: true, email: true } } }
    })
    return gifts.map(({ giver, ...gift }) => ({ ...gift, name: giver?.name ?? null, email: giver?.email ?? null }))
  }

  async keepGift(botId: string, kind: GiftKind, ref: string, by: string | null, at: Date): Promise<void> {
    if (by === null) {
      await this.dropGift(botId, kind, ref)
      return
    }
    await this.database.botGift.upsert({
      where: { botId_kind_ref: { botId, kind, ref } },
      create: { botId, kind, ref, givenBy: by, givenAt: at },
      update: { givenBy: by, givenAt: at }
    })
  }

  async dropGift(botId: string, kind: GiftKind, ref: string): Promise<void> {
    await this.database.botGift.deleteMany({ where: { botId, kind, ref } })
  }
}
