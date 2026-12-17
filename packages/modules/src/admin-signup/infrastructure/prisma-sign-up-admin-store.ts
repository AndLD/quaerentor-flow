import { USER_ACCESS } from '../../accounts/index.js'
import type { Database } from '../../database/index.js'
import type { SignUpAdminStore, WaitingRecord } from '../application/sign-up-admin-store.js'

const WAITING = { access: USER_ACCESS.Waiting }
/** Who `removeWaiting` deletes: no role, no bot and no run, which would stop the delete or are not a waiting person's. */
const REMOVABLE = { ...WAITING, roles: { none: {} }, bots: { none: {} }, runs: { none: {} } }

export class PrismaSignUpAdminStore implements SignUpAdminStore {
  constructor(private readonly database: Database) {}

  activeAccounts(): Promise<number> {
    return this.database.user.count({ where: { access: USER_ACCESS.Active } })
  }

  waitingCount(): Promise<number> {
    return this.database.user.count({ where: WAITING })
  }

  async waiting(limit: number): Promise<WaitingRecord[]> {
    const rows = await this.database.user.findMany({
      where: WAITING,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: limit,
      select: { id: true, email: true, name: true, createdAt: true }
    })
    return rows
  }

  async isRemovable(userId: string): Promise<boolean> {
    return (await this.database.user.count({ where: { id: userId, ...REMOVABLE } })) > 0
  }

  async removeWaiting(userId: string): Promise<boolean> {
    // The conditions are in the delete itself, so that a person approved between the check and the delete is not deleted; the sessions and
    // the limits go with the user by their foreign keys
    const { count } = await this.database.user.deleteMany({
      where: { id: userId, ...REMOVABLE }
    })
    return count > 0
  }
}
