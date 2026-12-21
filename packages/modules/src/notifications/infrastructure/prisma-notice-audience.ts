import { ACCOUNT_ACCESS } from '@quaerentor/contracts'
import type { Database } from '../../database/index.js'
import type { NoticeAudience } from '../application/notice-audience.js'

const ACTIVE = { access: ACCOUNT_ACCESS.Active }

export class PrismaNoticeAudience implements NoticeAudience {
  constructor(private readonly database: Database) {}

  count(): Promise<number> {
    return this.database.user.count({ where: ACTIVE })
  }

  async idsAfter(after: string | undefined, limit: number): Promise<readonly string[]> {
    const users = await this.database.user.findMany({
      where: { ...ACTIVE, ...(after !== undefined && { id: { gt: after } }) },
      select: { id: true },
      orderBy: { id: 'asc' },
      take: limit
    })
    return users.map(({ id }) => id)
  }
}
