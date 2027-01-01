import { BOT_REVIEW_STATE, BOT_STATE, NETWORK, PAUSE_REASON, VERSION_AUTHOR } from '@quaerentor/contracts'
import {
  DELIVERY_STATE,
  FINISHED_RUN_STATES,
  LIBRARY_VISIBILITY,
  type RunState,
  RUN_STATE,
  ongoingOfUser
} from '@quaerentor/kernel'
import { randomUUID } from 'node:crypto'
import { BOT_ACCESS } from '../../bot-access/index.js'
import { appendVersion } from '../../bot-versions/index.js'
import type { Database } from '../../database/index.js'
import { Prisma } from '../../generated/prisma/client.js'
import { breachedLimits, exceeds, LIMIT } from '../../plans/index.js'
import {
  HANDOVER,
  type HandoverOutcome,
  type HandoverRequest,
  type HandoverStore
} from '../application/handover-store.js'
import { handoverKeepsOf } from '../application/invitation-store.js'

const UNFINISHED: RunState[] = Object.values(RUN_STATE).filter((state) => !FINISHED_RUN_STATES.includes(state))

/** How long a delivery that is still pending counts as one that works: a resend, a take-down or a clearing that the runner is at. */
const PENDING_DELIVERY_HOURS = 1

const HOUR_MS = 3_600_000

type Transaction = Prisma.TransactionClient

interface StoredConfiguration {
  readonly topics?: readonly { readonly fixedItems?: readonly unknown[] }[]
  readonly destinations?: readonly { readonly network?: string }[]
}

/** The limited parts of a stored configuration, read defensively: a configuration that cannot be read has none. */
const limitedOf = (configuration: StoredConfiguration): Parameters<typeof breachedLimits>[0] => ({
  topics: (configuration.topics ?? []).map((topic) => ({ fixedItems: topic.fixedItems ?? [] })),
  // The retention is cut to the plan at each read, so it never refuses a handover
  retention: { enabled: false, days: 0 }
})

/**
 * The handing over of a bot (task 22.6): one transaction under the hold of both users' rows (in the order of their ids) and the bot's, as a run's start and the
 * erasure of a run take them (record 0002, rule 1), so that none starts, ends or erases in between.
 */
export class PrismaHandoverStore implements HandoverStore {
  constructor(private readonly database: Database) {}

  handOver(request: HandoverRequest): Promise<HandoverOutcome> {
    return this.database.$transaction((transaction) => this.handOverIn(transaction, request))
  }

  private async handOverIn(transaction: Transaction, request: HandoverRequest): Promise<HandoverOutcome> {
    const { invitationId, newOwnerId, at } = request
    // The offer's row is held, so that nothing ends it between the read and the end below
    const [offer] = await transaction.$queryRaw<
      { bot_id: string; invited_by: string; access: string; keeps: string | null }[]
    >`
      select bot_id, invited_by, access, keeps from bot_invitations where id = ${invitationId}::uuid for update`
    if (offer?.access !== BOT_ACCESS.Owner) return { kind: HANDOVER.Ended }
    const botId = offer.bot_id
    const formerOwnerId = offer.invited_by
    // The people of a bot are counted under this lock, which the accepting of a guest's invitation takes too
    await transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`bot-room:${botId}`}))`
    // The users' rows in the order of their ids, then the bot's
    await transaction.$queryRaw`
      select id from users where id in (${formerOwnerId}::uuid, ${newOwnerId}::uuid) order by id for update`
    await transaction.$queryRaw`select id from bots where id = ${botId}::uuid for update`
    const bot = await transaction.bot.findUnique({ where: { id: botId } })
    // The offer of a user who is no longer the bot's owner, or of a bot that was deleted meanwhile, ends
    if (bot === null || bot.deletedAt !== null || bot.userId !== formerOwnerId || bot.userId === newOwnerId) {
      await transaction.botInvitation.deleteMany({ where: { id: invitationId } })
      return { kind: HANDOVER.Ended }
    }
    // A refusal changes nothing: the offer waits, and the transaction ends with no write
    if (await this.works(transaction, botId, at)) return { kind: HANDOVER.Busy }
    const version = await transaction.botVersion.findUnique({
      where: { botId_version: { botId, version: bot.version } },
      select: { configuration: true }
    })
    const configuration = (version?.configuration ?? {}) as StoredConfiguration
    const passed: string[] = [...breachedLimits(limitedOf(configuration), request.limits)]
    const owned = await transaction.bot.count({ where: { userId: newOwnerId, deletedAt: null } })
    if (exceeds(owned + 1, request.limits.bots)) passed.unshift(LIMIT.Bots)
    if (passed.length > 0) return { kind: HANDOVER.DoesNotFit, limits: passed }
    await transaction.botInvitation.delete({ where: { id: invitationId } })

    // No secret changes hands: the tokens of the channels, the keys of the data requests with the origins they were given for, and the bot's own keys
    await transaction.botSecret.deleteMany({ where: { botId } })
    await transaction.requestSecret.deleteMany({ where: { botId } })
    await transaction.botApiKey.deleteMany({ where: { botId } })
    // What the guests gave to the bot goes with the secrets it noted (task I-233)
    await transaction.botGift.deleteMany({ where: { botId } })
    // A bot handed over leaves its readers behind, and the invitations that were made for it let no one in (phase 27)
    await transaction.readerBot.deleteMany({ where: { botId } })
    await transaction.readerLink.updateMany({
      where: { botId, cancelledAt: null },
      data: { cancelledAt: at }
    })
    // The connecting of a channel that waits was made by the former owner's Telegram bot and account
    await transaction.channelConnection.deleteMany({ where: { botId } })
    // The draft was written for the former owner's channels and keys, and the guests' work in it is lost with it
    await transaction.botDraft.deleteMany({ where: { botId } })
    // What the former owner was told of this bot goes on no longer: what it said is gone with the tokens and the keys
    await transaction.ongoingAlarm.deleteMany({
      where: { name: { startsWith: ongoingOfUser(formerOwnerId), contains: botId } }
    })
    // What the former owner's plan left out of the bot is the plan's of that owner, so the new owner's bot starts whole (the plan fits the bot, the offer says)
    await transaction.planRest.deleteMany({ where: { botId } })
    await transaction.botGuest.updateMany({ where: { botId }, data: { keepFirst: false } })
    await transaction.bot.update({
      where: { id: botId },
      data: { userId: newOwnerId, state: BOT_STATE.Paused, pauseReason: PAUSE_REASON.Handover, updatedAt: at }
    })
    await this.handPrivateEntries(transaction, botId, formerOwnerId, newOwnerId, at)
    // The personal digest goes to the former owner's private chat: it is taken out of the settings, as a version of the service's own that says the
    // settings changed, so that a page left open from before the handover cannot save the digest back (the sources of the version are those the bot has now)
    const destinations = configuration.destinations ?? []
    const withoutDigest = destinations.filter(({ network }) => network !== NETWORK.Digest)
    if (withoutDigest.length !== destinations.length) {
      await appendVersion(
        transaction,
        botId,
        { version: bot.version, name: bot.name, userId: newOwnerId, deleted: false },
        {
          author: VERSION_AUTHOR.Service,
          at,
          configuration: { ...configuration, destinations: withoutDigest } as Prisma.InputJsonObject,
          settingsChanged: true
        }
      )
    }
    // A post that waits for review is the new owner's to decide
    await transaction.runReview.updateMany({
      where: { run: { botId }, state: 'waiting' },
      data: { userId: newOwnerId }
    })
    // The bot leaves the library: its public page would carry the new owner's name and picture, which they did not choose
    // as the owner's own take-out of it is: the snapshots go, so that none of the former owner's waits for an admin or comes back public under the new
    // owner's name, and the review starts again
    await transaction.botSnapshot.deleteMany({ where: { botId } })
    await transaction.botProfile.updateMany({
      where: { botId },
      data: {
        published: false,
        review: BOT_REVIEW_STATE.None,
        reviewReason: null,
        reviewBasis: null,
        reviewRuleId: null,
        reviewAskedAt: null,
        updateReason: null,
        updatedAt: at
      }
    })
    // The invitations that wait were the former owner's: they end, and the addresses are erased with them
    await transaction.botInvitation.deleteMany({ where: { botId } })
    // The new owner is no guest of their own bot; the former owner may stay as one, the newest of the guests and so the first to rest
    await transaction.botGuest.deleteMany({ where: { botId, userId: newOwnerId } })
    const keeps = handoverKeepsOf(offer.keeps)
    if (keeps !== 'none') {
      await transaction.botGuest.create({
        data: { botId, userId: formerOwnerId, access: keeps, grantedBy: newOwnerId, createdAt: at, updatedAt: at }
      })
    }
    await transaction.botHandover.create({
      data: { id: request.recordId, botId, fromUserId: formerOwnerId, toUserId: newOwnerId, keeps, at }
    })
    const guests = await transaction.botGuest.findMany({
      where: { botId, userId: { not: formerOwnerId } },
      select: { userId: true }
    })
    return {
      kind: HANDOVER.Done,
      botId,
      botName: bot.name,
      formerOwnerId,
      keeps,
      guestIds: guests.map(({ userId }) => userId)
    }
  }

  /**
   * The private sources that the former owner added and the bot uses are copied into the new owner's, and the bot's uses point at the copies, so that the
   * erasure of the former owner (which deletes their private entries, and the uses with them) leaves the bot's sources whole. The former owner's other bots
   * keep the entries they use.
   */
  private async handPrivateEntries(
    transaction: Transaction,
    botId: string,
    formerOwnerId: string,
    newOwnerId: string,
    at: Date
  ): Promise<void> {
    const ofFormer = { visibility: LIBRARY_VISIBILITY.Private, addedBy: formerOwnerId }
    const used = await transaction.libraryUse.findMany({ where: { botId, entry: ofFormer }, include: { entry: true } })
    const copies = new Map<string, string>()
    const copy = async (entry: (typeof used)[number]['entry']): Promise<string> => {
      const known = copies.get(entry.id)
      if (known !== undefined) return known
      // The new owner may have the same private source already
      const theirs = await transaction.libraryEntry.findFirst({
        where: {
          visibility: LIBRARY_VISIBILITY.Private,
          addedBy: newOwnerId,
          kind: entry.kind,
          address: entry.address
        },
        select: { id: true }
      })
      const id = theirs?.id ?? randomUUID()
      copies.set(entry.id, id)
      if (theirs !== null) return id
      let feedId = entry.feedId
      if (feedId !== null) {
        const feed = await transaction.libraryEntry.findFirst({ where: { id: feedId, ...ofFormer } })
        // An outlet's own private feed goes with it
        if (feed !== null) feedId = await copy(feed)
      }
      const { tags, ...rest } = entry
      await transaction.libraryEntry.create({
        data: {
          ...rest,
          id,
          addedBy: newOwnerId,
          feedId,
          tags: tags ?? Prisma.DbNull,
          createdAt: at,
          updatedAt: at
        }
      })
      return id
    }
    for (const { entry } of used) {
      const id = await copy(entry)
      await transaction.libraryUse.updateMany({ where: { botId, entryId: entry.id }, data: { entryId: id } })
    }
  }

  // A run of the bot is at work, or a delivery of it was asked for a moment ago and is not done (a resend, a take-down, a clearing)
  private async works(transaction: Transaction, botId: string, at: Date): Promise<boolean> {
    const [runs, deliveries] = await Promise.all([
      transaction.run.count({ where: { botId, state: { in: UNFINISHED } } }),
      transaction.delivery.count({
        where: {
          botId,
          state: DELIVERY_STATE.Pending,
          updatedAt: { gt: new Date(at.getTime() - PENDING_DELIVERY_HOURS * HOUR_MS) }
        }
      })
    ])
    return runs + deliveries > 0
  }
}
