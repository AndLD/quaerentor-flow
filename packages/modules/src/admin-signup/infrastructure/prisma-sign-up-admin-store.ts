import { SETUP_STEP } from '@quaerentor/contracts'
import { USER_ACCESS } from '../../accounts/index.js'
import { endInvitationsToAddressOf } from '../../bot-invitations/index.js'
import type { Database } from '../../database/index.js'
import type { SignUpAdminStore, WaitingRecord, WaitlistGroupRecord } from '../application/sign-up-admin-store.js'

const WAITING = { access: USER_ACCESS.Waiting }
const CONFIRMED_WAITING = { ...WAITING, emailConfirmed: true }
const OLDEST_FIRST = [{ createdAt: 'asc' as const }, { id: 'asc' as const }]
/** Who `removeWaiting` deletes: no role, no bot and no run, which would stop the delete or are not a waiting person's. */
const REMOVABLE = { ...WAITING, roles: { none: {} }, bots: { none: {} }, runs: { none: {} } }

const PERSON = { id: true, email: true, name: true, createdAt: true } as const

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
      orderBy: OLDEST_FIRST,
      take: limit,
      select: PERSON
    })
    return rows
  }

  confirmedWaitingCount(): Promise<number> {
    return this.database.user.count({ where: CONFIRMED_WAITING })
  }

  nextConfirmedWaiting(limit: number): Promise<WaitingRecord[]> {
    return this.database.user.findMany({ where: CONFIRMED_WAITING, orderBy: OLDEST_FIRST, take: limit, select: PERSON })
  }

  async isWaiting(userId: string): Promise<boolean> {
    return (await this.database.user.count({ where: { id: userId, ...WAITING } })) > 0
  }

  async recordGroup({ id, at, requested, members }: Parameters<SignUpAdminStore['recordGroup']>[0]): Promise<void> {
    // A person deleted in between (at their request) is not a member: the member's key refers to their record
    const present = await this.database.user.findMany({ where: { id: { in: [...members] } }, select: { id: true } })
    await this.database.waitlistGroup.create({
      data: {
        id,
        admittedAt: at,
        requested,
        size: members.length,
        members: { create: present.map(({ id: userId }) => ({ userId })) }
      }
    })
  }

  async groups(limit: number): Promise<WaitlistGroupRecord[]> {
    const groups = await this.database.waitlistGroup.findMany({ orderBy: { admittedAt: 'desc' }, take: limit })
    const ids = groups.map(({ id }) => id)
    const reached = async (step: string): Promise<Map<string, number>> => {
      const members = await this.database.waitlistGroupMember.findMany({
        where: { groupId: { in: ids }, user: { setupMarks: { some: { step } } } },
        select: { groupId: true }
      })
      const counts = new Map<string, number>()
      for (const { groupId } of members) counts.set(groupId, (counts.get(groupId) ?? 0) + 1)
      return counts
    }
    const [firstPost, realWork] = await Promise.all([reached(SETUP_STEP.PostSeen), reached(SETUP_STEP.RealWorkChosen)])
    return groups.map(({ id, admittedAt, requested, size }) => ({
      id,
      admittedAt,
      requested,
      size,
      firstPost: firstPost.get(id) ?? 0,
      realWork: realWork.get(id) ?? 0
    }))
  }

  async isRemovable(userId: string): Promise<boolean> {
    return (await this.database.user.count({ where: { id: userId, ...REMOVABLE } })) > 0
  }

  async removeWaiting(userId: string): Promise<boolean> {
    // The conditions are in the delete itself, so that a person approved between the check and the delete is not deleted; the sessions and
    // the limits go with the user by their foreign keys
    return this.database.$transaction(async (transaction) => {
      // The invitations that wait for the address end with the account (task 22.5); a person who is not removed keeps them
      // The person's row is held, so that an approval between the check and the delete cannot leave them without their invitations
      await transaction.$queryRaw`select id from users where id = ${userId}::uuid for update`
      const removable = (await transaction.user.count({ where: { id: userId, ...REMOVABLE } })) > 0
      if (!removable) return false
      await endInvitationsToAddressOf(transaction, userId)
      const { count } = await transaction.user.deleteMany({ where: { id: userId, ...REMOVABLE } })
      return count > 0
    })
  }
}
