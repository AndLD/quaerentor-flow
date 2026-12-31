import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { Prisma } from '../../generated/prisma/client.js'
import {
  BOT_REVIEW_STATE,
  type BotConfiguration,
  PRESS_DAYS,
  type BotReviewState,
  readStoredConfiguration,
  VERSION_AUTHOR,
  VERSION_CHANGE
} from '@quaerentor/contracts'
import { appendVersion, holdBot } from '../../bot-versions/index.js'
import { unusedImageKeys } from '../../bot-images/index.js'
import { USER_ACCESS } from '../../accounts/index.js'
import type { Database } from '../../database/index.js'
import {
  type BotsLibraryStore,
  type BotWithProfile,
  type ExpectedProfile,
  PROFILE_SAVE,
  type ProfileChange,
  type ProfileSaved,
  SNAPSHOT_STATUS,
  type SnapshotStatus,
  TAKE_BACK,
  type TakeBack,
  type StoredProfile,
  type StoredPublicBot,
  type StoredSnapshot
} from '../application/bots-library-store.js'
import {
  fingerprintSql,
  liveContentOf,
  type SnapshotContent,
  type SourcesView,
  tagKeysOf
} from '../application/snapshot-content.js'
import { type ChosenChannel, chosenOf, type SnapshotChannel, stillOffered } from '../application/public-channels.js'
import { publicBotWhere } from './public-bot-where.js'
import { colorOf, EARLIER, keysOf, SNAPSHOT_SELECT, snapshotOf, snapshotsOf } from './snapshot-rows.js'

/** How many of the newest public bots the suggestions of the tags read: the most used tags of the library are among them. */
const MOST_BOTS_READ_FOR_TAGS = 2000

const UNIQUE_VIOLATION = 'P2002'

/** The settings of the bot cannot be read, so no snapshot is made: thrown inside the save to undo it. */
class SettingsUnreadable extends Error {}

interface ProfileRow {
  readonly published: boolean
  readonly publishedAt: Date | null
  readonly anonymous: boolean
  readonly description: string
  readonly imageKey: string | null
  readonly coverImageKey: string | null
  readonly coverColor: string | null
  readonly blockedAt: Date | null
  readonly blockedReason: string | null
  readonly promotedOrder: number | null
  readonly review: string
  readonly reviewReason: string | null
  readonly hideRuns: boolean
  readonly everPublic: boolean
  readonly updateReason: string | null
  readonly autoUpdate: boolean
  readonly channels: unknown
}

const reviewOf = (review: string): BotReviewState =>
  // A state that this version does not know keeps the bot out of sight, as a review that has not approved it
  Object.values(BOT_REVIEW_STATE).find((known) => known === review) ?? BOT_REVIEW_STATE.Waiting
/** What a bot that never made a profile has: nothing published, no picture, nothing set by the admins. */
const NO_PROFILE: StoredProfile = {
  published: false,
  publishedAt: null,
  anonymous: false,
  description: '',
  imageKey: null,
  coverImageKey: null,
  coverColor: null,
  blockedReason: null,
  blocked: false,
  promoted: false,
  review: BOT_REVIEW_STATE.None,
  reviewReason: null,
  hideRuns: false,
  everPublic: false,
  updateReason: null,
  // On by default, for each bot (I-203)
  autoUpdate: true,
  channels: []
}

const profileOf = (row: ProfileRow | null): StoredProfile =>
  row === null
    ? NO_PROFILE
    : {
        published: row.published,
        publishedAt: row.publishedAt,
        anonymous: row.anonymous,
        description: row.description,
        imageKey: row.imageKey,
        coverImageKey: row.coverImageKey,
        coverColor: colorOf(row.coverColor),
        blockedReason: row.blockedReason,
        blocked: row.blockedAt !== null,
        promoted: row.promotedOrder !== null,
        review: reviewOf(row.review),
        reviewReason: row.reviewReason,
        hideRuns: row.hideRuns,
        everPublic: row.everPublic,
        updateReason: row.updateReason,
        autoUpdate: row.autoUpdate,
        channels: chosenOf(row.channels)
      }

/** What a query of the store can be asked in: the database or a transaction of it. */
type Queryable = Pick<Database, '$queryRaw'> | Pick<Prisma.TransactionClient, '$queryRaw'>

/** The fingerprint of the settings of a version of a bot, by the one expression that says it (`fingerprintSql`). */
async function fingerprintOf(database: Queryable, botId: string, version: number): Promise<string> {
  const rows = await database.$queryRaw<{ fingerprint: string }[]>(Prisma.sql`
    select ${Prisma.raw(fingerprintSql('v.configuration', 'v.sources'))} as fingerprint
    from bot_versions v where v.bot_id = ${botId}::uuid and v.version = ${version}`)
  return rows[0]?.fingerprint ?? ''
}

/**
 * Whether a version after `version` was made by hand and the public would see it (I-203): its author is not the service, and it changed the name, the public
 * profile or the sources, or the settings that a snapshot holds. A settings-only version counts when the fingerprint of the settings (which holds the
 * destinations' templates) differs from the version before it, or when the snapshot's content differs: the tags, and the texts the bot's own channels are
 * taken out of, which a channel that was added or taken away changes where a text names it. A version with no list of changes, or settings that cannot be
 * read, counts as one. A channel, a token or a secret that no text names is in no snapshot, so changing it stops nothing.
 */
async function changedByHand(database: Queryable, botId: string, version: number): Promise<boolean> {
  const rows = await database.$queryRaw<
    { version: number; author: string; changes: string[]; configuration: unknown; fingerprint: string }[]
  >(
    Prisma.sql`
      select v.version, v.author, v.changes, v.configuration, ${Prisma.raw(fingerprintSql('v.configuration', 'v.sources'))} as fingerprint
      from bot_versions v where v.bot_id = ${botId}::uuid and v.version >= ${version} order by v.version`
  )
  const [live] = await database.$queryRaw<{ name: string; description: string | null; channels: unknown }[]>(
    Prisma.sql`select b.name, p.description, p.channels from bots b left join bot_profiles p on p.bot_id = b.id where b.id = ${botId}::uuid`
  )
  // The texts that a snapshot holds beside the settings, as they stand: both versions of a pair are read with them, so that only the settings differ
  const contentOf = (configuration: unknown): string | null => {
    const reading = readStoredConfiguration(configuration)
    return reading.readable
      ? JSON.stringify(
          liveContentOf({
            name: live?.name ?? '',
            configuration: reading.configuration,
            description: live?.description ?? '',
            imageKey: null,
            coverImageKey: null,
            coverColor: null,
            sources: { shown: [], privateFeeds: new Set() },
            // The channels that the owner chose, as the versions stand: one put back to live is a change that the public would see (I-243)
            channels: chosenOf(live?.channels)
          })
        )
      : null
  }
  let before = rows[0]?.version === version ? rows[0] : null
  for (const row of rows) {
    if (row.version > version && row.author !== VERSION_AUTHOR.Service) {
      const settingsOnly = row.changes.length > 0 && row.changes.every((change) => change === VERSION_CHANGE.Settings)
      const unseen =
        settingsOnly &&
        before !== null &&
        row.fingerprint === before.fingerprint &&
        contentOf(row.configuration) !== null &&
        contentOf(row.configuration) === contentOf(before.configuration)
      if (!unseen) return true
    }
    before = row
  }
  return false
}

/** The presses of the buttons of a bot's channels, for each destination: in all and for the last days (I-243). */
async function pressesOf(
  database: Queryable,
  botId: string
): Promise<Map<string, { readonly total: number; readonly recent: number }>> {
  const rows = await database.$queryRaw<{ id: string; total: bigint; recent: bigint }[]>(Prisma.sql`
    select destination_id as id, sum(presses) as total, coalesce(sum(presses) filter (where day > current_date - ${PRESS_DAYS}::int), 0) as recent
    from bot_channel_presses where bot_id = ${botId}::uuid group by destination_id`)
  return new Map(rows.map(({ id, total, recent }) => [id, { total: Number(total), recent: Number(recent) }]))
}

/** The store of the bots library, over the bots and their users (it reads them, and writes only the profiles and the snapshots). */
export class PrismaBotsLibraryStore implements BotsLibraryStore {
  constructor(private readonly database: Database) {}

  async profileOf(userId: string, botId: string): Promise<BotWithProfile | null> {
    const row = await this.database.bot.findFirst({
      where: { id: botId, userId },
      select: {
        id: true,
        name: true,
        deletedAt: true,
        profile: {
          include: {
            snapshots: {
              where: { status: { in: [SNAPSHOT_STATUS.Public, SNAPSHOT_STATUS.Waiting] } },
              select: SNAPSHOT_SELECT
            }
          }
        },
        versions: { orderBy: { version: 'desc' }, take: 1, select: { version: true, configuration: true } },
        user: {
          select: {
            access: true,
            mayPublish: true,
            publishDeniedReason: true,
            name: true,
            deletion: { select: { userId: true } }
          }
        }
      }
    })
    if (row === null) return null
    const { user } = row
    const newest = row.versions[0]
    return {
      botId: row.id,
      name: row.name,
      hasProfile: row.profile !== null,
      deleted: row.deletedAt !== null,
      profile: profileOf(row.profile),
      live: {
        configuration: newest?.configuration,
        version: newest?.version ?? 0,
        fingerprint: newest === undefined ? '' : await fingerprintOf(this.database, botId, newest.version)
      },
      snapshots: snapshotsOf(row.profile?.snapshots ?? []),
      presses: await pressesOf(this.database, botId),
      owner: {
        active: user.access === USER_ACCESS.Active,
        deleting: user.deletion !== null,
        mayPublish: user.mayPublish,
        named: user.name !== null,
        publishDeniedReason: user.publishDeniedReason,
        name: user.name
      }
    }
  }

  async saveProfile(
    userId: string,
    botId: string,
    change: ProfileChange,
    at: Date,
    expected: ExpectedProfile
  ): Promise<ProfileSaved> {
    const bot = await this.database.bot.count({ where: { id: botId, userId, deletedAt: null } })
    if (bot === 0) return { outcome: PROFILE_SAVE.Missing, released: [] }
    // An automatic update changes a profile that is there: a bot with none was never public
    if (change.automatic === true && !expected.exists) return { outcome: PROFILE_SAVE.Skipped, released: [] }
    const data = {
      ...(change.published !== undefined && { published: change.published }),
      ...(change.publishedAt !== undefined && { publishedAt: change.publishedAt }),
      ...(change.anonymous !== undefined && { anonymous: change.anonymous }),
      ...(change.description !== undefined && { description: change.description }),
      ...(change.coverColor !== undefined && { coverColor: change.coverColor }),
      ...(change.coverColor != null && { coverImageKey: null as string | null }),
      ...(change.hideRuns !== undefined && { hideRuns: change.hideRuns }),
      ...(change.autoUpdate !== undefined && { autoUpdate: change.autoUpdate }),
      ...(change.channels !== undefined && { channels: change.channels.map((channel) => ({ ...channel })) }),
      ...(change.review !== undefined && {
        review: change.review.state,
        reviewReason: null,
        reviewBasis: change.review.basis,
        reviewRuleId: change.review.ruleId,
        reviewAskedAt: change.review.askedAt
      }),
      // A new snapshot, or a bot taken out, ends the reason of the last rejected update; a snapshot that is public makes the bot one that has been public
      ...((change.snapshot !== undefined || change.takeOut === true) && { updateReason: null }),
      ...(change.snapshot?.place === SNAPSHOT_STATUS.Public && { everPublic: true }),
      updatedAt: at
    }
    try {
      return await this.database.$transaction(async (transaction): Promise<ProfileSaved> => {
        // The bot is held against a save, a rename or a deletion until this save ends, so that the snapshot is made of one saved state of it, and a bot that
        // was deleted meanwhile is not published; held for the writing of a version too, since what the page shows is one (I-202)
        const alive = await holdBot(transaction, botId)
        if (alive === null || alive.userId !== userId || alive.deleted)
          return { outcome: PROFILE_SAVE.Missing, released: [] }
        const before = await transaction.botProfile.findUnique({
          where: { botId },
          select: { description: true, coverColor: true, coverImageKey: true, channels: true }
        })
        // A cover colour takes the cover image away, and the file goes if no snapshot shows it
        const coverGone = change.coverColor != null ? (before?.coverImageKey ?? null) : null
        if (!expected.exists) {
          await transaction.botProfile.create({ data: { botId, ...data, createdAt: at } })
        } else {
          // The profile is locked for the whole save: two requests of one owner at the same moment (two updates, a switch off and a switch on) are taken one
          // after the other, each against the snapshots that the one before left
          const [held] = await transaction.$queryRaw<
            { published: boolean; review: string; autoUpdate: boolean; updateReason: string | null }[]
          >`
            select published, review, auto_update as "autoUpdate", update_reason as "updateReason" from bot_profiles where bot_id = ${botId}::uuid for update`
          const current = await transaction.botSnapshot.findMany({
            where: { botId, status: { in: [SNAPSHOT_STATUS.Public, SNAPSHOT_STATUS.Waiting] } },
            select: { id: true, status: true, botVersion: true }
          })
          const idOf = (status: SnapshotStatus): string | null =>
            current.find((row) => row.status === status)?.id ?? null
          // The write holds only while the profile is as it was read
          if (
            held === undefined ||
            held.published !== expected.published ||
            held.review !== expected.review ||
            idOf(SNAPSHOT_STATUS.Waiting) !== expected.waiting ||
            idOf(SNAPSHOT_STATUS.Public) !== expected.public
          ) {
            return { outcome: PROFILE_SAVE.Conflict, released: [] }
          }
          // An automatic update is decided here, under the hold of the bot and the lock of its profile, so that a press and a version made at the same moment
          // are taken one after the other: it follows only a bot whose changes since the public snapshot are all automatic
          if (
            change.automatic === true &&
            !(await this.mayFollow(transaction, botId, held.autoUpdate && held.updateReason === null, current))
          ) {
            return { outcome: PROFILE_SAVE.Skipped, released: [] }
          }
          await transaction.botProfile.update({ where: { botId }, data })
        }
        // A new description or cover is a change of what the public page shows: a version of the bot, made by its user (I-202)
        const profileChanged =
          (change.description !== undefined && change.description !== (before?.description ?? '')) ||
          (change.coverColor !== undefined && change.coverColor !== (before?.coverColor ?? null)) ||
          (change.channels !== undefined && !isDeepStrictEqual(change.channels, chosenOf(before?.channels))) ||
          coverGone !== null
        if (profileChanged) {
          await appendVersion(transaction, botId, alive, {
            author: VERSION_AUTHOR.User,
            authorUserId: alive.userId,
            at,
            profileChanged
          })
        }
        const released: string[] = coverGone === null ? [] : [coverGone]
        if (change.takeOut === true) {
          const taken = await transaction.botSnapshot.findMany({ where: { botId }, select: SNAPSHOT_SELECT })
          await transaction.botSnapshot.deleteMany({ where: { botId } })
          released.push(...taken.flatMap(keysOf))
        }
        if (change.snapshot !== undefined) {
          // An automatic update is no change that the admins read (I-208): while nothing is marked, the day they last looked moves along with the public snapshot
          if (change.automatic === true && change.snapshot.place === SNAPSHOT_STATUS.Public) {
            await transaction.$executeRaw`
              update bot_profiles p set looked_at = ${at}
              where p.bot_id = ${botId}::uuid and p.looked_at is not null
                and not exists (select 1 from bot_snapshots s where s.bot_id = p.bot_id and s.status = ${SNAPSHOT_STATUS.Public} and s.made_at > p.looked_at)`
          }
          const made = await this.snapshotNow(transaction, botId, change.snapshot, at)
          // Nothing of the save is kept: a bot that is switched on with no snapshot would be one that no one reads
          if (made === null) throw new SettingsUnreadable()
          released.push(...made)
        }
        return { outcome: PROFILE_SAVE.Saved, released: await unusedImageKeys(transaction, released) }
      })
    } catch (error) {
      if (error instanceof SettingsUnreadable) return { outcome: PROFILE_SAVE.Unreadable, released: [] }
      // Another request made the profile first: this one was decided from a profile that is not there any more
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === UNIQUE_VIOLATION) {
        return { outcome: PROFILE_SAVE.Conflict, released: [] }
      }
      throw error
    }
  }

  /**
   * Whether the public snapshot of a bot follows it now (I-203): the checkbox is on and no update was rejected since (the user presses again, which clears
   * the reason; a rejected one never comes back by itself), the bot is in the library with a public snapshot and none waits for an admin (I-211), a
   * version came that no snapshot was made of, and no version by hand that the public would see has come since the public snapshot.
   */
  private async mayFollow(
    transaction: Prisma.TransactionClient,
    botId: string,
    autoUpdate: boolean,
    current: readonly { readonly status: string; readonly botVersion: number }[]
  ): Promise<boolean> {
    const shown = current.find(({ status }) => status === SNAPSHOT_STATUS.Public)
    const waiting = current.find(({ status }) => status === SNAPSHOT_STATUS.Waiting)
    // One update waits at a time (I-211): what an admin reads is never replaced by an automatic one, which needs no review and so has nothing to wait for
    if (!autoUpdate || shown === undefined || waiting !== undefined) return false
    const newest = await transaction.botVersion.aggregate({ where: { botId }, _max: { version: true } })
    if ((newest._max.version ?? 0) <= shown.botVersion) return false
    return !(await changedByHand(transaction, botId, shown.botVersion))
  }

  async takeBackUpdate(
    userId: string,
    botId: string
  ): Promise<{ readonly outcome: TakeBack; readonly released: readonly string[] }> {
    return this.database.$transaction(async (transaction) => {
      // The same order as a save: the bot is held, then the profile's row is locked, so that a press, an admin's decision and an automatic update that
      // come at the same moment are taken one after the other with this
      const alive = await holdBot(transaction, botId)
      if (alive === null || alive.userId !== userId || alive.deleted)
        return { outcome: TAKE_BACK.Missing, released: [] }
      const [held] = await transaction.$queryRaw<{ review: string }[]>`
        select review from bot_profiles where bot_id = ${botId}::uuid and published for update`
      if (held === undefined) return { outcome: TAKE_BACK.NothingWaits, released: [] }
      const rows = await transaction.botSnapshot.findMany({
        where: { botId, status: { in: [SNAPSHOT_STATUS.Public, SNAPSHOT_STATUS.Waiting] } },
        select: SNAPSHOT_SELECT
      })
      const { waiting, public: current } = snapshotsOf(rows)
      // Only an update is taken back, never a first publishing (it is taken back by taking the bot out of the library)
      if (waiting === null || current === null) return { outcome: TAKE_BACK.NothingWaits, released: [] }
      await transaction.botSnapshot.delete({ where: { id: waiting.id } })
      const gone = rows.find((row) => row.id === waiting.id)
      const released = await unusedImageKeys(transaction, gone === undefined ? [] : keysOf(gone))
      return { outcome: TAKE_BACK.Taken, released }
    })
  }

  async ownerOf(botId: string): Promise<string | null> {
    const row = await this.database.bot.findFirst({ where: { id: botId, deletedAt: null }, select: { userId: true } })
    return row?.userId ?? null
  }

  async claimChangeNotice(botId: string, at: Date): Promise<boolean> {
    const seen = await this.database.botProfile.count({ where: { AND: [publicBotWhere, { botId }] } })
    if (seen === 0) return false
    // Only while a mark stands: an admin who looked or gave a place meanwhile has seen the change, and the next one is told
    const claimed = await this.database.$executeRaw`
      update bot_profiles p set change_told_at = ${at}
      where p.bot_id = ${botId}::uuid and p.change_told_at is null and p.looked_at is not null
        and (p.promoted_order is not null or exists (select 1 from bot_landing_bots l where l.bot_id = p.bot_id))
        and exists (select 1 from bot_snapshots s where s.bot_id = p.bot_id and s.status = ${SNAPSHOT_STATUS.Public} and s.made_at > p.looked_at)`
    return claimed > 0
  }

  changedByHandSince(botId: string, version: number): Promise<boolean> {
    return changedByHand(this.database, botId, version)
  }

  /**
   * Makes the snapshot of the bot as it is saved now and puts it where the save says: the public one becomes an earlier one and the one that waited goes,
   * or the one that waited is replaced. Gives the keys of the pictures of what went, or none when the settings of the bot cannot be read.
   */
  private async snapshotNow(
    transaction: Prisma.TransactionClient,
    botId: string,
    snapshot: NonNullable<ProfileChange['snapshot']>,
    at: Date
  ): Promise<string[] | null> {
    const bot = await transaction.bot.findUnique({
      where: { id: botId },
      select: {
        name: true,
        profile: {
          select: { description: true, imageKey: true, coverImageKey: true, coverColor: true, channels: true }
        },
        versions: { orderBy: { version: 'desc' }, take: 1, select: { version: true, configuration: true } }
      }
    })
    const newest = bot?.versions[0]
    const reading = newest === undefined ? undefined : readStoredConfiguration(newest.configuration)
    if (bot === null || bot.profile === null || newest === undefined || reading === undefined || !reading.readable) {
      return null
    }
    const configuration: BotConfiguration = reading.configuration
    const content = liveContentOf({
      name: bot.name,
      configuration,
      description: bot.profile.description,
      imageKey: bot.profile.imageKey,
      coverImageKey: bot.profile.coverImageKey,
      coverColor: colorOf(bot.profile.coverColor),
      sources: await snapshot.sources(),
      channels: chosenOf(bot.profile.channels)
    })
    const fingerprint = await fingerprintOf(transaction, botId, newest.version)
    const existing = await transaction.botSnapshot.findMany({
      where: { botId, status: { in: [SNAPSHOT_STATUS.Public, SNAPSHOT_STATUS.Waiting] } },
      select: SNAPSHOT_SELECT
    })
    const released: string[] = []
    const waiting = existing.find(({ status }) => status === SNAPSHOT_STATUS.Waiting)
    const current = existing.find(({ status }) => status === SNAPSHOT_STATUS.Public)
    // An update that waited is replaced by the newer one, whether that one waits or is public at once
    if (waiting !== undefined) {
      await transaction.botSnapshot.delete({ where: { id: waiting.id } })
      released.push(...keysOf(waiting))
    }
    if (snapshot.place === SNAPSHOT_STATUS.Public && current !== undefined) {
      await transaction.botSnapshot.update({ where: { id: current.id }, data: EARLIER })
      released.push(...keysOf(current))
    }
    const last = await transaction.botSnapshot.aggregate({ where: { botId }, _max: { number: true } })
    await transaction.botSnapshot.create({
      data: {
        id: randomUUID(),
        botId,
        status: snapshot.place,
        number: (last._max.number ?? 0) + 1,
        madeAt: at,
        botVersion: newest.version,
        fingerprint,
        ...rowOf(content)
      }
    })
    return released
  }

  async publicBot(botId: string): Promise<StoredPublicBot | null> {
    const row = await this.database.botProfile.findFirst({
      where: { botId, ...publicBotWhere },
      select: {
        description: true,
        publishedAt: true,
        anonymous: true,
        imageKey: true,
        coverImageKey: true,
        coverColor: true,
        promotedOrder: true,
        review: true,
        reviewReason: true,
        published: true,
        blockedAt: true,
        blockedReason: true,
        hideRuns: true,
        everPublic: true,
        updateReason: true,
        autoUpdate: true,
        channels: true,
        snapshots: { where: { status: SNAPSHOT_STATUS.Public }, select: SNAPSHOT_SELECT },
        bot: { select: { id: true, user: { select: { name: true, avatarKey: true } } } }
      }
    })
    const snapshot = row?.snapshots[0]
    if (row === null || row.publishedAt === null || snapshot === undefined) return null
    const author = row.anonymous ? { name: null, avatarKey: null } : row.bot.user
    return {
      id: row.bot.id,
      snapshot: snapshotOf(snapshot),
      channels: await this.channelsOf(botId),
      channelIds: await this.channelIdsOf(botId, profileOf(row).channels, snapshotOf(snapshot).content?.channels ?? []),
      profile: { ...profileOf(row), publishedAt: row.publishedAt },
      author
    }
  }

  async previewBot(userId: string, botId: string, now: Date, sources: SourcesView): Promise<StoredPublicBot | null> {
    const bot = await this.database.bot.findFirst({
      where: { id: botId, userId, deletedAt: null },
      select: {
        id: true,
        name: true,
        profile: true,
        user: { select: { name: true, avatarKey: true } },
        versions: { orderBy: { version: 'desc' }, take: 1, select: { version: true, configuration: true } }
      }
    })
    const newest = bot?.versions[0]
    const reading = newest === undefined ? undefined : readStoredConfiguration(newest.configuration)
    if (bot === null || newest === undefined || reading === undefined || !reading.readable) return null
    const profile = profileOf(bot.profile)
    const content = liveContentOf({
      name: bot.name,
      configuration: reading.configuration,
      description: profile.description,
      imageKey: profile.imageKey,
      coverImageKey: profile.coverImageKey,
      coverColor: profile.coverColor,
      sources,
      channels: profile.channels
    })
    return {
      id: bot.id,
      // The bot as it would be after an update: made of the bot as it is saved, kept nowhere
      snapshot: {
        id: bot.id,
        status: SNAPSHOT_STATUS.Waiting,
        madeAt: now,
        botVersion: newest.version,
        fingerprint: await fingerprintOf(this.database, botId, newest.version),
        content
      },
      channels: reading.configuration.destinations.map(({ channel }) => channel),
      channelIds: content.channels.map(({ id }) => id),
      // Not published yet: the day it would be published on
      profile: { ...profile, publishedAt: profile.publishedAt ?? now },
      author: profile.anonymous ? { name: null, avatarKey: null } : bot.user
    }
  }

  async reviewBot(botId: string): Promise<{ bot: StoredPublicBot; public: StoredSnapshot | null } | null> {
    const row = await this.database.botProfile.findFirst({
      where: { botId, bot: { deletedAt: null } },
      select: {
        description: true,
        publishedAt: true,
        anonymous: true,
        imageKey: true,
        coverImageKey: true,
        coverColor: true,
        promotedOrder: true,
        review: true,
        reviewReason: true,
        published: true,
        blockedAt: true,
        blockedReason: true,
        hideRuns: true,
        everPublic: true,
        updateReason: true,
        autoUpdate: true,
        channels: true,
        snapshots: {
          where: { status: { in: [SNAPSHOT_STATUS.Public, SNAPSHOT_STATUS.Waiting] } },
          select: SNAPSHOT_SELECT
        },
        bot: { select: { id: true, user: { select: { name: true, avatarKey: true } } } }
      }
    })
    if (row === null) return null
    const { public: current, waiting } = snapshotsOf(row.snapshots)
    const shown = waiting ?? current
    if (shown === null) return null
    return {
      bot: {
        id: row.bot.id,
        snapshot: shown,
        channels: await this.channelsOf(botId),
        channelIds: shown.content?.channels.map(({ id }) => id) ?? [],
        profile: { ...profileOf(row), publishedAt: row.publishedAt ?? shown.madeAt },
        author: row.anonymous ? { name: null, avatarKey: null } : row.bot.user
      },
      public: current
    }
  }

  /** The live settings of a bot; none when they cannot be read. */
  private async liveConfigurationOf(botId: string): Promise<BotConfiguration | null> {
    const newest = await this.database.botVersion.findFirst({
      where: { botId },
      orderBy: { version: 'desc' },
      select: { configuration: true }
    })
    const reading = newest === null ? undefined : readStoredConfiguration(newest.configuration)
    return reading?.readable === true ? reading.configuration : null
  }

  /** The channels of the live settings of a bot; none when they cannot be read. */
  private async channelsOf(botId: string): Promise<string[]> {
    const configuration = await this.liveConfigurationOf(botId)
    return configuration === null ? [] : configuration.destinations.map(({ channel }) => channel)
  }

  /** The ids of the channels that the owner has switched on and that are live channels of the bot now (I-243). */
  private async channelIdsOf(
    botId: string,
    chosen: readonly ChosenChannel[],
    snapshot: readonly SnapshotChannel[]
  ): Promise<string[]> {
    const configuration = chosen.length === 0 ? null : await this.liveConfigurationOf(botId)
    if (configuration === null) return []
    // The snapshot's channel is the one chosen now only if the destination still has the address it had when the snapshot was made
    const held = new Map(snapshot.map(({ id, address }) => [id, address]))
    return stillOffered(chosen, configuration)
      .filter(({ destinationId, address }) => held.get(destinationId) === address)
      .map(({ destinationId }) => destinationId)
  }

  async publicTagKeys(userId: string): Promise<readonly (readonly string[])[]> {
    const rows = await this.database.botProfile.findMany({
      where: { AND: [publicBotWhere, { bot: { userId: { not: userId } } }] },
      select: { snapshots: { where: { status: SNAPSHOT_STATUS.Public }, select: { tagKeys: true } } },
      orderBy: { publishedAt: 'desc' },
      take: MOST_BOTS_READ_FOR_TAGS
    })
    return rows.flatMap(({ snapshots }) => snapshots.map(({ tagKeys }) => tagKeys)).filter((keys) => keys.length > 0)
  }
}

/** The columns of a snapshot's row that a content gives. */
function rowOf(
  content: SnapshotContent
): Omit<
  Prisma.BotSnapshotUncheckedCreateInput,
  'id' | 'botId' | 'status' | 'number' | 'madeAt' | 'botVersion' | 'fingerprint'
> {
  return {
    name: content.name,
    tags: [...content.tags],
    tagKeys: tagKeysOf(content.tags),
    language: content.settings.language,
    description: content.description,
    imageKey: content.imageKey,
    coverImageKey: content.coverImageKey,
    coverColor: content.coverColor,
    settings: content.settings,
    sources: content.sources.map((source) => ({ ...source })),
    channels: content.channels.map((channel) => ({ ...channel }))
  }
}
