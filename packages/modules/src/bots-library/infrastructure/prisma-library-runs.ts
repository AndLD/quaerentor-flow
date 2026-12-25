import { DIGEST_CHANNEL } from '@quaerentor/contracts'
import { CANDIDATE_FATE, DELIVERY_STATE, LAST_RUN_TRIGGERS, RUN_STATE, STAGE } from '@quaerentor/kernel'
import { Prisma } from '../../generated/prisma/client.js'
import type { Database } from '../../database/index.js'
import type { LibraryRuns, StoredPublicRun } from '../application/library-runs.js'
import { SNAPSHOT_STATUS } from '../application/bots-library-store.js'
import { fingerprintSql } from '../application/snapshot-content.js'
import { lastShownRuns, RUN_IS_SHOWN_SQL, shownVersions } from './shown-runs.js'

/** The deliveries that hold a post a channel has: sent, in part or whole, and not taken down. */
const IN_CHANNEL: readonly string[] = [DELIVERY_STATE.Delivered, DELIVERY_STATE.Partly]

/** How many of the newest published runs are looked at to find those whose post is still in a channel: a few taken down do not empty the list. */
const SCANNED_RUNS = 40

interface StoredMessage {
  readonly kind?: unknown
  readonly body?: unknown
  readonly id?: unknown
}

/** The text messages that a channel got: a message that has an id; the media's address is never read. */
const sentTexts = (messages: unknown): string[] =>
  (Array.isArray(messages) ? (messages as StoredMessage[]) : []).flatMap(({ kind, body, id }) =>
    kind === 'text' && typeof body === 'string' && typeof id === 'number' ? [body] : []
  )

/** The version of the bot that the post of a run was last written for again, when it was. */
function postVersionOf(stages: unknown): number | undefined {
  const record =
    typeof stages === 'object' && stages !== null
      ? (stages as Record<string, { postVersion?: unknown } | undefined>)[STAGE.Publishing]
      : undefined
  return typeof record?.postVersion === 'number' ? record.postVersion : undefined
}

/** The runs of the bots library (task 25.4), over the runs, their candidates and their deliveries; it only reads. */
export class PrismaLibraryRuns implements LibraryRuns {
  constructor(private readonly database: Database) {}

  lastRunOf(botIds: readonly string[], including?: string): Promise<ReadonlyMap<string, Date>> {
    return lastShownRuns(this.database, botIds, including ?? null)
  }

  async hiddenCount(botId: string, since: Date): Promise<number> {
    const rows = await this.database.$queryRaw<{ hidden: number }[]>(Prisma.sql`
      with shown as (${shownVersions([botId], null)})
      select count(*)::int as hidden
      from runs r
      where r.bot_id = ${botId}::uuid and r.trigger = any(${[...LAST_RUN_TRIGGERS]}) and r.state = ${RUN_STATE.Published} and r.created_at >= ${since}
        and not ${RUN_IS_SHOWN_SQL}`)
    return rows[0]?.hidden ?? 0
  }

  async publishedRuns(botId: string, limit: number, current: string): Promise<readonly StoredPublicRun[]> {
    const scanned = await this.database.run.findMany({
      where: { botId, trigger: { in: [...LAST_RUN_TRIGGERS] }, state: RUN_STATE.Published },
      orderBy: { createdAt: 'desc' },
      take: SCANNED_RUNS,
      select: { id: true, createdAt: true, botVersion: true, stages: true }
    })
    // Which versions of the settings these runs were made with (the one they started with, and the one their post was written again for), and what the public sees of each (I-199)
    const versionsOf = (run: { botVersion: number; stages: unknown }): number[] => [
      run.botVersion,
      ...(postVersionOf(run.stages) === undefined ? [] : [postVersionOf(run.stages) ?? run.botVersion])
    ]
    const fingerprints = await this.fingerprintsOf(botId, [...new Set(scanned.flatMap(versionsOf))])
    const published = new Set([
      current,
      ...(
        await this.database.botSnapshot.findMany({
          where: { botId, status: { in: [SNAPSHOT_STATUS.Public, SNAPSHOT_STATUS.Earlier] } },
          select: { fingerprint: true }
        })
      ).map(({ fingerprint }) => fingerprint)
    ])
    /** The run is shown only when every version it took is published; it is of an earlier snapshot when one of them is not the one shown. */
    const earlierOf = new Map<string, boolean>()
    for (const run of scanned) {
      const prints = versionsOf(run).map((version) => fingerprints.get(version))
      if (prints.every((print) => print !== undefined && published.has(print))) {
        earlierOf.set(
          run.id,
          prints.some((print) => print !== current)
        )
      }
    }
    const runs = scanned.filter(({ id }) => earlierOf.has(id))
    if (runs.length === 0) return []
    const runIds = runs.map(({ id }) => id)
    // Every delivery of the runs names a channel that a text of the post may name, whatever became of it; only a delivery in a channel holds a post
    const deliveries = await this.database.delivery.findMany({
      where: { runId: { in: runIds }, botId },
      orderBy: { createdAt: 'asc' },
      select: { runId: true, chat: true, state: true, messages: true }
    })
    const chosen: { id: string; createdAt: Date; messages: string[]; channels: string[] }[] = []
    for (const { id, createdAt } of runs) {
      const own = deliveries.filter(({ runId }) => runId === id)
      // The first destination's post stands for the run; the others hold the same news
      const messages = own
        .filter(({ state, chat }) => IN_CHANNEL.includes(state) && chat !== DIGEST_CHANNEL)
        .map(({ messages: stored }) => sentTexts(stored))
        .find((texts) => texts.length > 0)
      if (messages === undefined) continue
      chosen.push({ id, createdAt, messages, channels: own.map(({ chat }) => chat) })
      if (chosen.length === limit) break
    }
    if (chosen.length === 0) return []
    const fates = await this.database.runCandidate.groupBy({
      by: ['runId', 'fate'],
      where: { runId: { in: chosen.map(({ id }) => id) } },
      _count: { _all: true }
    })
    const found = new Map<string, number>()
    const taken = new Map<string, number>()
    for (const { runId, fate, _count } of fates) {
      found.set(runId, (found.get(runId) ?? 0) + _count._all)
      if (fate === CANDIDATE_FATE.Taken) taken.set(runId, _count._all)
    }
    return chosen.map(({ id, createdAt, messages, channels }) => ({
      startedAt: createdAt,
      found: found.get(id) ?? 0,
      taken: taken.get(id) ?? 0,
      messages,
      channels,
      earlier: earlierOf.get(id) ?? true
    }))
  }

  private async fingerprintsOf(botId: string, versions: readonly number[]): Promise<ReadonlyMap<number, string>> {
    if (versions.length === 0) return new Map()
    const rows = await this.database.$queryRaw<{ version: number; fingerprint: string }[]>(Prisma.sql`
      select v.version, ${Prisma.raw(fingerprintSql('v.configuration'))} as fingerprint
      from bot_versions v where v.bot_id = ${botId}::uuid and v.version = any(${[...versions]})`)
    return new Map(rows.map(({ version, fingerprint }) => [version, fingerprint]))
  }
}
