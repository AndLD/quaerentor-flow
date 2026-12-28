import { USER_ACCESS } from '../../accounts/index.js'
import { BOT_ACCESS, GIFT_KIND, type GiftKind } from '../../bot-access/index.js'
import type { Database } from '../../database/index.js'
import type { GiftRow, ManagerRow, ManagerStore } from '../application/manager-notices.js'

export class PrismaManagerStore implements ManagerStore {
  constructor(private readonly database: Database) {}

  async managerOf(botId: string, userId: string): Promise<ManagerRow | null> {
    const guest = await this.database.botGuest.findFirst({
      where: {
        botId,
        userId,
        access: BOT_ACCESS.Manager,
        restsSince: null,
        user: { access: USER_ACCESS.Active },
        // As the guard reads it: the bot of an owner who is blocked or being deleted is shut to its guests
        bot: { deletedAt: null, user: { access: USER_ACCESS.Active, deletion: null } }
      },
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
    // A note whose secret is gone (a channel dropped by a save, a Telegram bot removed) is no gift any more
    const [tokens, providers, names] = await Promise.all([
      this.database.botSecret.findMany({ where: { botId }, select: { destinationId: true } }),
      this.database.botApiKey.findMany({ where: { botId }, select: { provider: true } }),
      this.database.requestSecret.findMany({ where: { botId }, select: { name: true } })
    ])
    const alive: Record<string, ReadonlySet<string>> = {
      [GIFT_KIND.ChannelToken]: new Set(tokens.map(({ destinationId }) => destinationId)),
      [GIFT_KIND.ApiKey]: new Set(providers.map(({ provider }) => provider)),
      [GIFT_KIND.RequestSecret]: new Set(names.map(({ name }) => name))
    }
    return gifts
      .filter(({ kind, ref }) => alive[kind]?.has(ref) === true)
      .map(({ giver, ...gift }) => ({ ...gift, name: giver?.name ?? null, email: giver?.email ?? null }))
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
