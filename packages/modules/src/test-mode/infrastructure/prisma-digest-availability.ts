import { SERVICE_BOT_CHECK } from '@quaerentor/contracts'
import type { Database } from '../../database/index.js'
import type { DigestAvailability } from '../application/digest-availability.js'

export class PrismaDigestAvailability implements DigestAvailability {
  constructor(private readonly database: Database) {}

  async unavailable(userId: string): Promise<boolean> {
    const [chat, closed, check] = await Promise.all([
      this.database.telegramChat.count({ where: { userId } }),
      this.database.testClosure.count({ where: { userId } }),
      this.database.serviceCheck.findUnique({ where: { target: SERVICE_BOT_CHECK } })
    ])
    // A bot never checked, or last seen well, is taken as answering
    const refused = check?.badAt != null && (check.okAt === null || check.badAt > check.okAt)
    return chat === 0 || closed > 0 || refused
  }
}
