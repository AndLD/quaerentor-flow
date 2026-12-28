import type { SharedBotNotice } from '@quaerentor/contracts'
import { USER_ACCESS } from '../../accounts/index.js'
import { GUEST_ACCESS } from '../../bot-access/index.js'
import type { Database } from '../../database/index.js'
import type { SharedBotNoticeStore } from '../application/shared-bot-notices.js'

/** A bot an editor or a manager may choose for: not deleted, its owner's account open, and the guest's access not resting. */
const OPEN = {
  access: { in: [GUEST_ACCESS.Editor, GUEST_ACCESS.Manager] as string[] },
  restsSince: null,
  bot: { deletedAt: null, user: { access: USER_ACCESS.Active, deletion: null } }
} as const

export class PrismaSharedBotNoticeStore implements SharedBotNoticeStore {
  constructor(private readonly database: Database) {}

  async editorOf(userId: string): Promise<readonly SharedBotNotice[]> {
    const rows = await this.database.botGuest.findMany({
      where: { userId, ...OPEN },
      select: { botId: true, notifyTrouble: true, bot: { select: { name: true } } },
      orderBy: [{ createdAt: 'desc' }, { botId: 'asc' }]
    })
    return rows.map((row) => ({ botId: row.botId, botName: row.bot.name, trouble: row.notifyTrouble }))
  }

  async set(userId: string, botId: string, trouble: boolean): Promise<SharedBotNotice | null> {
    const { count } = await this.database.botGuest.updateMany({
      where: { userId, botId, ...OPEN },
      data: { notifyTrouble: trouble }
    })
    if (count !== 1) return null
    const row = await this.database.botGuest.findUniqueOrThrow({
      where: { botId_userId: { botId, userId } },
      select: { notifyTrouble: true, bot: { select: { name: true } } }
    })
    return { botId, botName: row.bot.name, trouble: row.notifyTrouble }
  }
}
