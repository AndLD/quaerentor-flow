import { USER_ACCESS } from '../../accounts/index.js'
import { type GuestAccess, guestAccessOf } from '../../bot-access/index.js'
import type { Database } from '../../database/index.js'
import type {
  BotSharingRow,
  GuestRow,
  InvitationStore,
  InvitationView,
  InvitedAccount,
  SharedBotRow,
  StoredInvitation
} from '../application/invitation-store.js'

/** An invitation that has not ended: its clock is held, or its time has not come. */
const live = (now: Date): { OR: [{ pausedAt: { not: null } }, { expiresAt: { gt: Date } }] } => ({
  OR: [{ pausedAt: { not: null } }, { expiresAt: { gt: now } }]
})

const storedOf = (row: {
  id: string
  botId: string
  invitedBy: string
  email: string
  access: string
  createdAt: Date
  expiresAt: Date
  pausedAt: Date | null
}): StoredInvitation => ({
  id: row.id,
  botId: row.botId,
  invitedBy: row.invitedBy,
  email: row.email,
  access: guestAccessOf(row.access),
  createdAt: row.createdAt,
  expiresAt: row.expiresAt,
  pausedAt: row.pausedAt
})

const WITH_BOT = {
  bot: {
    select: {
      name: true,
      deletedAt: true,
      user: {
        select: { name: true, email: true, language: true, access: true, deletion: { select: { userId: true } } }
      }
    }
  }
} as const

const viewOf = (
  row: Parameters<typeof storedOf>[0] & {
    bot: {
      name: string
      deletedAt: Date | null
      user: {
        name: string | null
        email: string | null
        language: string
        access: string
        deletion: { userId: string } | null
      }
    }
  }
): InvitationView => ({
  ...storedOf(row),
  botName: row.bot.name,
  botClosed: row.bot.deletedAt !== null || row.bot.user.access !== USER_ACCESS.Active || row.bot.user.deletion !== null,
  ownerName: row.bot.user.name,
  ownerEmail: row.bot.user.email,
  ownerLanguage: row.bot.user.language
})

const accountOf = (row: {
  id: string
  email: string | null
  emailConfirmed: boolean
  name: string | null
  language: string
  access: string
}): InvitedAccount => ({
  id: row.id,
  email: row.email,
  emailConfirmed: row.emailConfirmed,
  name: row.name,
  language: row.language,
  access: row.access
})

const ACCOUNT = { id: true, email: true, emailConfirmed: true, name: true, language: true, access: true } as const

const guestOf = (row: {
  userId: string
  access: string
  createdAt: Date
  user: { name: string | null; email: string | null }
}): GuestRow => ({
  userId: row.userId,
  name: row.user.name,
  email: row.user.email,
  access: guestAccessOf(row.access),
  since: row.createdAt
})

/** The invitations over a store (task 22.3). */
export class PrismaInvitationStore implements InvitationStore {
  constructor(private readonly database: Database) {}

  replace(invitation: StoredInvitation, sendId: string, since: Date, limit: number): Promise<boolean> {
    return this.database.$transaction(async (transaction) => {
      // One owner's invitations are made one at a time: the count of the day, and a bot's invitation to an address that is taken place of, are not raced
      await transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`bot-invitations:${invitation.invitedBy}`}))`
      const sent = await transaction.botInvitationSend.count({
        where: { userId: invitation.invitedBy, at: { gte: since } }
      })
      if (sent >= limit) return false
      await transaction.botInvitation.deleteMany({ where: { botId: invitation.botId, email: invitation.email } })
      await transaction.botInvitation.create({ data: invitation })
      await transaction.botInvitationSend.create({
        data: { id: sendId, userId: invitation.invitedBy, at: invitation.createdAt }
      })
      return true
    })
  }

  async find(id: string): Promise<InvitationView | null> {
    const row = await this.database.botInvitation.findUnique({ where: { id }, include: WITH_BOT })
    return row === null ? null : viewOf(row)
  }

  async ofBot(botId: string, now: Date): Promise<readonly StoredInvitation[]> {
    const rows = await this.database.botInvitation.findMany({
      where: { botId, ...live(now) },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }]
    })
    return rows.map(storedOf)
  }

  async forEmail(email: string, userId: string, now: Date): Promise<readonly InvitationView[]> {
    const rows = await this.database.botInvitation.findMany({
      where: {
        email,
        ...live(now),
        // A bot that is deleted, or of an owner who is blocked or leaving, is not offered, and nor is an owner whom the user refused
        bot: { deletedAt: null, user: { access: USER_ACCESS.Active, deletion: null } },
        inviter: { refusedByOthers: { none: { userId } } }
      },
      include: WITH_BOT,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }]
    })
    return rows.map(viewOf)
  }

  async remove(id: string, botId?: string): Promise<boolean> {
    const { count } = await this.database.botInvitation.deleteMany({ where: { id, ...(botId && { botId }) } })
    return count === 1
  }

  async resume(id: string, expiresAt: Date): Promise<void> {
    await this.database.botInvitation.updateMany({ where: { id }, data: { expiresAt, pausedAt: null } })
  }

  accept(invitation: StoredInvitation, userId: string, at: Date): Promise<boolean> {
    return this.database.$transaction(async (transaction) => {
      const { count } = await transaction.botInvitation.deleteMany({ where: { id: invitation.id } })
      if (count !== 1) return false
      await transaction.botGuest.upsert({
        where: { botId_userId: { botId: invitation.botId, userId } },
        create: {
          botId: invitation.botId,
          userId,
          access: invitation.access satisfies GuestAccess,
          grantedBy: invitation.invitedBy,
          createdAt: at,
          updatedAt: at
        },
        update: { access: invitation.access, updatedAt: at }
      })
      return true
    })
  }

  async refuseOwner(userId: string, ownerId: string, at: Date): Promise<void> {
    await this.database.botInvitationRefusal.upsert({
      where: { userId_ownerId: { userId, ownerId } },
      create: { userId, ownerId, createdAt: at },
      update: {}
    })
  }

  async refusesOwner(userId: string, ownerId: string): Promise<boolean> {
    return (await this.database.botInvitationRefusal.count({ where: { userId, ownerId } })) > 0
  }

  async account(userId: string): Promise<InvitedAccount | null> {
    const row = await this.database.user.findUnique({ where: { id: userId }, select: ACCOUNT })
    return row === null ? null : accountOf(row)
  }

  async accountOfEmail(email: string): Promise<InvitedAccount | null> {
    // The address is compared whole, in lower case: a pattern match would take `_` for any letter and give an invitation to another person
    const found = await this.database.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "users" WHERE lower("email") = ${email.toLowerCase()}
      ORDER BY "email_confirmed" DESC, "created_at" ASC LIMIT 1`
    const [first] = found
    return first === undefined ? null : this.account(first.id)
  }

  async guests(botId: string): Promise<readonly GuestRow[]> {
    const rows = await this.database.botGuest.findMany({
      where: { botId },
      include: { user: { select: { name: true, email: true } } },
      orderBy: [{ createdAt: 'asc' }, { userId: 'asc' }]
    })
    return rows.map(guestOf)
  }

  async guest(botId: string, userId: string): Promise<GuestRow | null> {
    const row = await this.database.botGuest.findUnique({
      where: { botId_userId: { botId, userId } },
      include: { user: { select: { name: true, email: true } } }
    })
    return row === null ? null : guestOf(row)
  }

  async sharingOf(botId: string): Promise<BotSharingRow | null> {
    const bot = await this.database.bot.findFirst({
      where: { id: botId, deletedAt: null },
      select: {
        version: true,
        user: { select: { name: true, email: true } },
        _count: { select: { guests: true } }
      }
    })
    if (bot === null) return null
    const newest = await this.database.botVersion.findUnique({
      where: { botId_version: { botId, version: bot.version } },
      select: { createdAt: true, author: true, authorUserId: true, authorUser: { select: { name: true, email: true } } }
    })
    return {
      ownerName: bot.user.name,
      ownerEmail: bot.user.email,
      guests: bot._count.guests,
      lastSaved:
        newest === null || bot.version < 1
          ? null
          : {
              version: bot.version,
              author: newest.author,
              userId: newest.authorUserId,
              name: newest.authorUser?.name ?? null,
              email: newest.authorUser?.email ?? null,
              at: newest.createdAt
            }
    }
  }

  async sharedWith(userId: string): Promise<readonly SharedBotRow[]> {
    const rows = await this.database.botGuest.findMany({
      where: {
        userId,
        bot: { deletedAt: null, user: { access: USER_ACCESS.Active, deletion: null } }
      },
      include: {
        bot: {
          select: {
            id: true,
            name: true,
            state: true,
            pauseReason: true,
            version: true,
            updatedAt: true,
            user: { select: { name: true, email: true } }
          }
        }
      },
      orderBy: [{ bot: { updatedAt: 'desc' } }, { botId: 'asc' }]
    })
    return rows.map(({ bot, access }) => ({
      id: bot.id,
      name: bot.name,
      state: bot.state,
      pauseReason: bot.pauseReason,
      version: bot.version,
      updatedAt: bot.updatedAt,
      access: guestAccessOf(access),
      ownerName: bot.user.name,
      ownerEmail: bot.user.email
    }))
  }

  async guestCounts(ownerId: string): Promise<ReadonlyMap<string, number>> {
    const grouped = await this.database.botGuest.groupBy({
      by: ['botId'],
      where: { bot: { userId: ownerId, deletedAt: null } },
      _count: { _all: true }
    })
    return new Map(grouped.map(({ botId, _count }) => [botId, _count._all]))
  }

  async setGuestAccess(botId: string, userId: string, access: GuestAccess, at: Date): Promise<boolean> {
    const { count } = await this.database.botGuest.updateMany({
      where: { botId, userId },
      data: { access, updatedAt: at }
    })
    return count === 1
  }

  async botNames(botId: string): Promise<{ readonly botName: string; readonly ownerId: string } | null> {
    const bot = await this.database.bot.findFirst({
      where: { id: botId, deletedAt: null },
      select: { name: true, userId: true }
    })
    return bot === null ? null : { botName: bot.name, ownerId: bot.userId }
  }

  holdWaiting(now: Date): Promise<number> {
    return this.database.$executeRaw`
      UPDATE "bot_invitations" SET "paused_at" = ${now}
      WHERE "paused_at" IS NULL AND "expires_at" > ${now}
        AND EXISTS (
          SELECT 1 FROM "users" WHERE lower("users"."email") = "bot_invitations"."email" AND "users"."access" = ${USER_ACCESS.Waiting})
        AND NOT EXISTS (
          SELECT 1 FROM "users" WHERE lower("users"."email") = "bot_invitations"."email" AND "users"."access" = ${USER_ACCESS.Active} AND "users"."email_confirmed")`
  }

  releaseAdmitted(now: Date): Promise<number> {
    return this.database.$executeRaw`
      UPDATE "bot_invitations" SET "expires_at" = "expires_at" + (${now}::timestamptz - "paused_at"), "paused_at" = NULL
      WHERE "paused_at" IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM "users" WHERE lower("users"."email") = "bot_invitations"."email" AND "users"."access" = ${USER_ACCESS.Waiting})`
  }

  async endOld(now: Date, madeBefore: Date): Promise<number> {
    const { count } = await this.database.botInvitation.deleteMany({
      where: {
        OR: [
          { pausedAt: null, expiresAt: { lte: now } },
          { createdAt: { lt: madeBefore } },
          // A bot that was deleted keeps its row: its invitations end with it, and their addresses are erased
          { bot: { deletedAt: { not: null } } }
        ]
      }
    })
    return count
  }

  async pruneSends(before: Date): Promise<number> {
    const { count } = await this.database.botInvitationSend.deleteMany({ where: { at: { lt: before } } })
    return count
  }
}
