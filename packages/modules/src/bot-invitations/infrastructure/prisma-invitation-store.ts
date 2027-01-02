import { USER_ACCESS } from '../../accounts/index.js'
import { BOT_ACCESS, GUEST_ACCESS, type GuestAccess, guestAccessOf } from '../../bot-access/index.js'
import { type Database, userIdsOfEmail } from '../../database/index.js'
import {
  ACCEPTED,
  type Accepted,
  type BotSharingRow,
  type ExpiredInvitation,
  type GuestRow,
  type InvitationStore,
  type InvitationView,
  type InvitedAccount,
  type OwnedGuest,
  invitationAccessOf,
  keepsOf,
  REPLACED,
  type Replaced,
  type SharedBotRow,
  type StoredInvitation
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
  keeps: string | null
  createdAt: Date
  expiresAt: Date
  pausedAt: Date | null
}): StoredInvitation => ({
  id: row.id,
  botId: row.botId,
  invitedBy: row.invitedBy,
  email: row.email,
  access: invitationAccessOf(row.access),
  keeps: keepsOf(row.keeps),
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
  restsSince: Date | null
  user: { name: string | null; email: string | null }
}): GuestRow => ({
  userId: row.userId,
  name: row.user.name,
  email: row.user.email,
  access: guestAccessOf(row.access),
  since: row.createdAt,
  restsSince: row.restsSince
})

/** The invitations over a store (task 22.3). */
export class PrismaInvitationStore implements InvitationStore {
  constructor(private readonly database: Database) {}

  replace(
    invitation: StoredInvitation,
    sendId: string,
    since: Date,
    limit: number,
    room: { readonly people: number; readonly seenAfter: Date }
  ): Promise<Replaced> {
    return this.database.$transaction(async (transaction) => {
      // One owner's invitations are made one at a time: the count of the day, and a bot's invitation to an address that is taken place of, are not raced
      await transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`bot-invitations:${invitation.invitedBy}`}))`
      // The people of a bot are counted under a lock of the bot, which the accepting of an invitation takes too: an invitation that becomes a guest is counted once
      await transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`bot-room:${invitation.botId}`}))`
      // The bot may have been handed over while this waited for the lock: its former owner invites nobody to it any more
      const owns = await transaction.bot.count({
        where: { id: invitation.botId, userId: invitation.invitedBy, deletedAt: null }
      })
      if (owns === 0) return REPLACED.NotOwner
      const [guests, waiting] = await Promise.all([
        transaction.botGuest.count({ where: { botId: invitation.botId } }),
        transaction.botInvitation.count({
          where: {
            botId: invitation.botId,
            email: { not: invitation.email },
            // An offer to hand the bot over is no guest: it takes no room
            access: { not: BOT_ACCESS.Owner },
            createdAt: { gt: room.seenAfter }
          }
        })
      ])
      const handover = invitation.access === BOT_ACCESS.Owner
      if (!handover && guests + waiting >= room.people) return REPLACED.NoRoom
      const sent = await transaction.botInvitationSend.count({
        where: { userId: invitation.invitedBy, at: { gte: since } }
      })
      if (sent >= limit) return REPLACED.DayUsed
      // One offer to hand the bot over waits at a time: a new one takes the place of the one before, to whatever address
      if (handover) {
        await transaction.botInvitation.deleteMany({ where: { botId: invitation.botId, access: BOT_ACCESS.Owner } })
      }
      await transaction.botInvitation.deleteMany({ where: { botId: invitation.botId, email: invitation.email } })
      await transaction.botInvitation.create({ data: invitation })
      await transaction.botInvitationSend.create({
        data: { id: sendId, userId: invitation.invitedBy, at: invitation.createdAt }
      })
      return REPLACED.Made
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

  accept(
    invitation: StoredInvitation & { readonly access: GuestAccess },
    userId: string,
    at: Date,
    guests: number
  ): Promise<Accepted> {
    return this.database.$transaction(async (transaction) => {
      await transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`bot-room:${invitation.botId}`}))`
      // The inviter must still own the bot: an invitation of its former owner does not make a guest of it
      const owned = await transaction.bot.count({
        where: { id: invitation.botId, userId: invitation.invitedBy, deletedAt: null }
      })
      if (owned === 0) return ACCEPTED.Ended
      // A guest whose access holds takes no more room; one whose access rests, or a new one, needs it
      const existing = await transaction.botGuest.findUnique({
        where: { botId_userId: { botId: invitation.botId, userId } },
        select: { restsSince: true }
      })
      if (existing === null || existing.restsSince !== null) {
        const others = await transaction.botGuest.count({
          where: { botId: invitation.botId, userId: { not: userId } }
        })
        if (others >= guests) return ACCEPTED.NoRoom
      }
      const { count } = await transaction.botInvitation.deleteMany({ where: { id: invitation.id } })
      if (count !== 1) return ACCEPTED.Ended
      await transaction.botGuest.upsert({
        where: { botId_userId: { botId: invitation.botId, userId } },
        create: {
          botId: invitation.botId,
          userId,
          access: invitation.access,
          grantedBy: invitation.invitedBy,
          createdAt: at,
          updatedAt: at
        },
        update: {
          access: invitation.access,
          updatedAt: at,
          restsSince: null,
          ...(invitation.access === GUEST_ACCESS.Viewer && { notifyTrouble: false })
        }
      })
      return ACCEPTED.Accepted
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
    const row = await this.database.user.findFirst({
      where: { id: { in: await userIdsOfEmail(this.database, email) } },
      select: ACCOUNT,
      orderBy: [{ emailConfirmed: 'desc' }, { createdAt: 'asc' }]
    })
    return row === null ? null : accountOf(row)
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
        // The people the bot is shared with now: a guest whose access rests sees nothing of it
        _count: { select: { guests: { where: { restsSince: null } } } }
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
        // A guest whose access rests has none: the bot is not listed, as its page says there is no such bot
        restsSince: null,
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
      where: { restsSince: null, bot: { userId: ownerId, deletedAt: null } },
      _count: { _all: true }
    })
    return new Map(grouped.map(({ botId, _count }) => [botId, _count._all]))
  }

  async setGuestAccess(botId: string, userId: string, access: GuestAccess, at: Date): Promise<boolean> {
    const { count } = await this.database.botGuest.updateMany({
      where: { botId, userId },
      // A viewer is told nothing of trouble: the wish is the editor's, and is off again when the access is given anew
      data: { access, updatedAt: at, ...(access === GUEST_ACCESS.Viewer && { notifyTrouble: false }) }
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

  async ownersWithGuests(): Promise<readonly string[]> {
    const rows = await this.database.bot.findMany({
      where: { deletedAt: null, guests: { some: {} }, user: { access: USER_ACCESS.Active, deletion: null } },
      distinct: ['userId'],
      select: { userId: true }
    })
    return rows.map(({ userId }) => userId)
  }

  async guestsOfOwner(ownerId: string): Promise<readonly OwnedGuest[]> {
    const rows = await this.database.botGuest.findMany({
      where: { bot: { userId: ownerId, deletedAt: null, user: { access: USER_ACCESS.Active, deletion: null } } },
      select: { botId: true, userId: true, access: true, restsSince: true, bot: { select: { name: true } } },
      // The guests an owner chose to keep when their plan shrank come first (17.9), then those who came first
      orderBy: [{ botId: 'asc' }, { keepFirst: 'desc' }, { createdAt: 'asc' }, { userId: 'asc' }]
    })
    return rows.map((row) => ({
      botId: row.botId,
      botName: row.bot.name,
      userId: row.userId,
      access: guestAccessOf(row.access),
      restsSince: row.restsSince
    }))
  }

  async markResting(botId: string, userId: string, at: Date): Promise<boolean> {
    const { count } = await this.database.botGuest.updateMany({
      where: { botId, userId, restsSince: null },
      data: { restsSince: at }
    })
    return count === 1
  }

  async markRoom(botId: string, userId: string): Promise<boolean> {
    const { count } = await this.database.botGuest.updateMany({
      where: { botId, userId, restsSince: { not: null } },
      data: { restsSince: null }
    })
    return count === 1
  }

  async claimExpired(now: Date, days: number): Promise<readonly ExpiredInvitation[]> {
    const claimed = await this.database.$queryRaw<
      { id: string; bot_id: string; invited_by: string; email: string; access: string; name: string }[]
    >`
      UPDATE "bot_invitations" AS "invitation" SET "expiry_told_at" = ${now}
      FROM "bots" AS "bot"
      WHERE "bot"."id" = "invitation"."bot_id" AND "bot"."deleted_at" IS NULL
        AND "invitation"."expiry_told_at" IS NULL
        AND "invitation"."created_at" + (${days} * interval '1 day') <= ${now}
      RETURNING "invitation"."id", "invitation"."bot_id", "invitation"."invited_by", "invitation"."email", "invitation"."access", "bot"."name"`
    return claimed.map((row) => ({
      id: row.id,
      botId: row.bot_id,
      botName: row.name,
      invitedBy: row.invited_by,
      email: row.email,
      access: invitationAccessOf(row.access)
    }))
  }

  async pruneSends(before: Date): Promise<number> {
    const { count } = await this.database.botInvitationSend.deleteMany({ where: { at: { lt: before } } })
    return count
  }
}
