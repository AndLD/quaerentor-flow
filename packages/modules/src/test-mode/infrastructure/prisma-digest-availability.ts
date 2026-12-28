import type { Database } from '../../database/index.js'
import { serviceBotIsDown } from '../../service-bot/index.js'
import type { DigestAvailability } from '../application/digest-availability.js'

export class PrismaDigestAvailability implements DigestAvailability {
  constructor(private readonly database: Database) {}

  async unavailable(userId: string, chatNeeded = true): Promise<boolean> {
    const [chat, closed, down] = await Promise.all([
      this.database.telegramChat.count({ where: { userId } }),
      this.database.testClosure.count({ where: { userId } }),
      serviceBotIsDown(this.database)
    ])
    return (chatNeeded && chat === 0) || closed > 0 || down
  }
}
