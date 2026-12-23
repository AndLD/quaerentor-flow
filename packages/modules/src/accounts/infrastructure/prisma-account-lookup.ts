import type { Database } from '../../database/index.js'
import type { AccountLookup } from '../application/failed-sign-ins.js'

export class PrismaAccountLookup implements AccountLookup {
  constructor(private readonly database: Pick<Database, 'user'>) {}

  async idOfEmail(email: string): Promise<string | null> {
    const row = await this.database.user.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
      select: { id: true },
      orderBy: { createdAt: 'asc' }
    })
    return row === null ? null : row.id
  }
}
