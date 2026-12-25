import { BOT_STATE, PAUSE_REASON, type BotState, type PauseReason, userTagColourSchema } from '@quaerentor/contracts'
import { z } from 'zod'
import { ACCEPTED_LEGAL_COLUMNS, acceptedLegalOf, USER_ACCESS, type UserAccess } from '../../accounts/index.js'
import type { Database } from '../../database/index.js'
import type { AdminUserRecord, UserAdminStore, UserPosition } from '../application/user-admin-store.js'

interface UserRow {
  readonly id: string
  readonly email: string | null
  readonly name: string | null
  readonly access: string
  readonly plan: string
  readonly createdAt: Date
  readonly _count: { readonly roles: number }
  readonly userTags: readonly {
    readonly tag: { readonly id: string; readonly title: string; readonly titleKey: string; readonly colour: string }
  }[]
}

const USER_FIELDS = {
  id: true,
  email: true,
  name: true,
  access: true,
  plan: true,
  createdAt: true,
  _count: { select: { roles: true } },
  userTags: { select: { tag: { select: { id: true, title: true, colour: true, titleKey: true } } } }
} as const

const accessOf = (access: string): UserAccess =>
  Object.values(USER_ACCESS).find((known) => known === access) ?? USER_ACCESS.Active

const userOf = ({ id, email, name, access, plan, createdAt, _count, userTags }: UserRow): AdminUserRecord => ({
  id,
  email,
  name,
  access: accessOf(access),
  plan,
  admin: _count.roles > 0,
  tags: [...userTags]
    .map(({ tag }) => tag)
    .sort((a, b) => a.titleKey.localeCompare(b.titleKey) || a.id.localeCompare(b.id))
    .map(({ id, title, colour }) => ({ id, title, colour: userTagColourSchema.parse(colour) })),
  createdAt
})

const stateOf = (state: string): BotState => (state === BOT_STATE.Paused ? BOT_STATE.Paused : BOT_STATE.Active)

const reasonOf = (reason: string | null): PauseReason | undefined =>
  Object.values(PAUSE_REASON).find((known) => known === reason)

const uuid = z.uuid()

/** A search as the text to find in a column: Prisma passes `contains` to LIKE as it is, so a `%` or a `_` is a character of the text, not a wildcard. */
const literal = (search: string): string => search.replace(/[\\%_]/g, (character) => `\\${character}`)

/** The users of the service as the admin area reads and changes them, in the store. */
export class PrismaUserAdminStore implements UserAdminStore {
  constructor(private readonly database: Database) {}

  async page(
    search: string,
    after: UserPosition | null,
    size: number,
    tags: readonly string[] = []
  ): Promise<readonly AdminUserRecord[]> {
    const text = literal(search)
    const rows = await this.database.user.findMany({
      where: {
        AND: [
          // Every tag asked for: one condition each, so that a user is in the list only when they hold them all
          ...tags.map((tagId) => ({ userTags: { some: { tagId } } })),
          search === ''
            ? {}
            : {
                OR: [
                  { email: { contains: text, mode: 'insensitive' } },
                  { name: { contains: text, mode: 'insensitive' } },
                  ...(uuid.safeParse(search).success ? [{ id: search }] : [])
                ]
              },
          after === null
            ? {}
            : { OR: [{ createdAt: { lt: after.createdAt } }, { createdAt: after.createdAt, id: { lt: after.id } }] }
        ]
      },
      select: USER_FIELDS,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: size
    })
    return rows.map(userOf)
  }

  async find(userId: string): ReturnType<UserAdminStore['find']> {
    const row = await this.database.user.findUnique({
      where: { id: userId },
      select: {
        ...USER_FIELDS,
        testClosure: { select: { userId: true } },
        serviceKeyUser: { select: { userId: true } },
        timeZone: true,
        testResidence: { select: { outside: true } },
        mayPublish: true,
        publishDeniedReason: true,
        legalAcceptances: {
          orderBy: [{ acceptedAt: 'asc' }, { document: 'asc' }, { id: 'asc' }],
          select: ACCEPTED_LEGAL_COLUMNS
        },
        bots: {
          where: { deletedAt: null },
          select: { id: true, name: true, state: true, pauseReason: true, updatedAt: true },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }]
        }
      }
    })
    if (row === null) return null
    const publishedBots = await this.database.botProfile.count({
      where: { published: true, bot: { userId, deletedAt: null } }
    })
    return {
      user: userOf(row),
      testClosed: row.testClosure !== null,
      serviceKeys: row.serviceKeyUser !== null,
      timeZone: row.timeZone,
      livesOutside: row.testResidence?.outside ?? null,
      publishRight: {
        mayPublish: row.mayPublish,
        // A reason is told only while the right is taken
        reason: row.mayPublish ? null : row.publishDeniedReason,
        publishedBots
      },
      legalAcceptances: acceptedLegalOf(row.legalAcceptances),
      bots: row.bots.map(({ id, name, state, pauseReason, updatedAt }) => {
        const reason = reasonOf(pauseReason)
        return { id, name, state: stateOf(state), ...(reason && { pauseReason: reason }), updatedAt }
      })
    }
  }

  async block(userId: string, at: Date): Promise<boolean> {
    return this.database.$transaction(async (transaction) => {
      const { count } = await transaction.user.updateMany({
        // A role given since the service looked still keeps the user from being blocked
        where: { id: userId, access: USER_ACCESS.Active, roles: { none: {} } },
        data: { access: USER_ACCESS.Blocked }
      })
      if (count === 0) return false
      await transaction.bot.updateMany({
        where: { userId, deletedAt: null, state: BOT_STATE.Active },
        data: { state: BOT_STATE.Paused, pauseReason: PAUSE_REASON.Blocked, updatedAt: at }
      })
      return true
    })
  }

  async identityOf(userId: string): ReturnType<UserAdminStore['identityOf']> {
    const row = await this.database.user.findUnique({
      where: { id: userId },
      select: { subject: true, googleOnly: true, _count: { select: { roles: true } } }
    })
    return row === null ? null : { subject: row.subject, googleOnly: row.googleOnly, admin: row._count.roles > 0 }
  }

  async recordAuthenticatorOff(userId: string): Promise<void> {
    await this.database.user.updateMany({ where: { id: userId }, data: { authenticator: false } })
  }

  async setTestClosed(userId: string, closed: boolean, at: Date): Promise<boolean> {
    if (!closed) return (await this.database.testClosure.deleteMany({ where: { userId } })).count > 0
    const made = await this.database.testClosure.createMany({ data: { userId, closedAt: at }, skipDuplicates: true })
    return made.count > 0
  }

  async setServiceKeys(userId: string, on: boolean, at: Date): Promise<boolean> {
    if (!on) return (await this.database.serviceKeyUser.deleteMany({ where: { userId } })).count > 0
    if ((await this.database.user.count({ where: { id: userId } })) === 0) return false
    const made = await this.database.serviceKeyUser.createMany({
      data: { userId, enabledAt: at },
      skipDuplicates: true
    })
    return made.count > 0
  }

  async unblock(userId: string): Promise<boolean> {
    const { count } = await this.database.user.updateMany({
      where: { id: userId, access: USER_ACCESS.Blocked },
      data: { access: USER_ACCESS.Active }
    })
    return count > 0
  }
}
