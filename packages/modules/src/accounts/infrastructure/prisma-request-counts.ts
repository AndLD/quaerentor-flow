import type { Database } from '../../database/index.js'
import type { RequestCounts } from '../application/sign-up-limits.js'

export class PrismaRequestCounts implements RequestCounts {
  constructor(private readonly database: Pick<Database, 'requestCount'>) {}

  async add(key: string, windowStart: Date): Promise<number> {
    // One statement, so that requests that come together are counted one by one
    const row = await this.database.requestCount.upsert({
      where: { key_windowStart: { key, windowStart } },
      create: { key, windowStart, count: 1 },
      update: { count: { increment: 1 } },
      select: { count: true }
    })
    return row.count
  }

  async count(key: string, windowStart: Date): Promise<number> {
    const row = await this.database.requestCount.findUnique({
      where: { key_windowStart: { key, windowStart } },
      select: { count: true }
    })
    return row === null ? 0 : row.count
  }

  async deleteBefore(before: Date): Promise<void> {
    await this.database.requestCount.deleteMany({ where: { windowStart: { lt: before } } })
  }
}
