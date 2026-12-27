import { type Database, userIdsOfEmail } from '../../database/index.js'
import type { AccountLookup } from '../application/failed-sign-ins.js'

export class PrismaAccountLookup implements AccountLookup {
  constructor(private readonly database: Pick<Database, '$queryRaw'>) {}

  async idOfEmail(email: string): Promise<string | null> {
    const [oldest] = await userIdsOfEmail(this.database, email)
    return oldest ?? null
  }
}
