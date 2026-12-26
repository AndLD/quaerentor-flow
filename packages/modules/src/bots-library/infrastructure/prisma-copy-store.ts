import type { Database } from '../../database/index.js'
import type { CopyStore, StoredCopy } from '../application/copy-store.js'

/** The copies of public bots in the store (task 25.6): a row of `bot_copies` for each, which the counts of the library read. */
export class PrismaCopyStore implements CopyStore {
  constructor(private readonly database: Database) {}

  async ownerOf(botId: string): Promise<string | null> {
    const bot = await this.database.bot.findFirst({ where: { id: botId, deletedAt: null }, select: { userId: true } })
    return bot?.userId ?? null
  }

  async record({ copyBotId, sourceBotId, userId, createdAt }: StoredCopy): Promise<void> {
    await this.database.botCopy.createMany({
      data: [{ copyBotId, sourceBotId, userId, createdAt }],
      skipDuplicates: true
    })
  }
}
