import type { Database } from '../../database/index.js'
import type { UserPlanStore } from '../application/user-plans.js'

/** The plan of a user in the store: the column `plan` of `users`. */
export class PrismaUserPlanStore implements UserPlanStore {
  constructor(private readonly database: Database) {}

  async set(userId: string, plan: string): Promise<boolean> {
    const { count } = await this.database.user.updateMany({ where: { id: userId }, data: { plan } })
    return count > 0
  }
}
