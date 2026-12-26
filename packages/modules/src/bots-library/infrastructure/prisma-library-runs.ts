import { DIGEST_CHANNEL } from '@quaerentor/contracts'
import { CANDIDATE_FATE, DELIVERY_STATE, LAST_RUN_TRIGGERS, RUN_STATE, STAGE } from '@quaerentor/kernel'
import { Prisma } from '../../generated/prisma/client.js'
import type { Database } from '../../database/index.js'
import type { LibraryRuns, StoredPublicRun } from '../application/library-runs.js'
import { fingerprintSql } from '../application/snapshot-content.js'
import { lastShownRuns, RUN_IS_SHOWN_SQL, shownVersions } from './shown-runs.js'

/** The deliveries that hold a post a channel has: sent, in part or whole, and not taken down. */
const IN_CHANNEL: readonly string[] = [DELIVERY_STATE.Delivered, DELIVERY_STATE.Partly]

/** A run that may be shown, as the store reads it. */
interface ShownRun {
  readonly id: string
  readonly createdAt: Date
  readonly botVersion: number
  readonly stages: unknown
}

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
  const { postVersion } = (stages as Record<string, { postVersion?: unknown }>)[STAGE.Publishing] ?? {}
  return typeof postVersion === 'number' ? postVersion : undefined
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
    const runs = await this.shownRuns(botId, limit, current)
    if (runs.length === 0) return []
    // Which versions of the settings these runs were made with (the one they started with, and the one their post was written again for), and what the public sees of each (I-199)
    const fingerprints = await this.fingerprintsOf(botId, [
      ...new Set(
        runs.flatMap((run) => [run.botVersion, postVersionOf(run.stages)].filter((version) => version !== undefined))
      )
    ])
    // A run is of an earlier snapshot when one of the versions it took is not the one shown
    const earlierOf = new Map(
      runs.map((run) => [
        run.id,
        [run.botVersion, postVersionOf(run.stages)].some(
          (version) => version !== undefined && fingerprints.get(version) !== current
        )
      ])
    )
    // Every delivery of the runs names a channel that a text of the post may name, whatever became of it; only a delivery in a channel holds a post
    const deliveries = await this.database.delivery.findMany({
      where: { runId: { in: runs.map(({ id }) => id) }, botId },
      orderBy: { createdAt: 'asc' },
      select: { runId: true, chat: true, state: true, messages: true }
    })
    const chosen = runs.flatMap(({ id, createdAt }) => {
      const own = deliveries.filter(({ runId }) => runId === id)
      // The first destination's post stands for the run; the others hold the same news
      const messages = own
        .filter(({ state, chat }) => IN_CHANNEL.includes(state) && chat !== DIGEST_CHANNEL)
        .map(({ messages: stored }) => sentTexts(stored))
        .find((texts) => texts.length > 0)
      return messages === undefined ? [] : [{ id, createdAt, messages, channels: own.map(({ chat }) => chat) }]
    })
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
      earlier: earlierOf.get(id) === true
    }))
  }

  /**
   * The newest runs that may be shown, at most `limit`: the filter comes before the taking, so that runs that are hidden (made with settings that are not
   * published, or whose post was taken down) never use up the places of those that are shown (I-209). A run is shown by the rule of `RUN_IS_SHOWN_SQL`, with the
   * settings `current` stands for, and when a delivery of it holds a text in a channel, as `sentTexts` reads it.
   */
  private async shownRuns(botId: string, limit: number, current: string): Promise<ShownRun[]> {
    return this.database.$queryRaw<ShownRun[]>(Prisma.sql`
      with shown as (${shownVersions([botId], current)})
      select r.id, r.created_at as "createdAt", r.bot_version as "botVersion", r.stages
      from runs r
      where r.bot_id = ${botId}::uuid and r.trigger = any(${[...LAST_RUN_TRIGGERS]}) and r.state = ${RUN_STATE.Published}
        and ${RUN_IS_SHOWN_SQL}
        and exists (
          select 1 from deliveries d
          where d.run_id = r.id and d.bot_id = r.bot_id and d.state = any(${[...IN_CHANNEL]}) and d.chat <> ${DIGEST_CHANNEL}
            and exists (
              select 1 from jsonb_array_elements(case when jsonb_typeof(d.messages) = 'array' then d.messages else '[]'::jsonb end) m
              where m->>'kind' = 'text' and jsonb_typeof(m->'body') = 'string' and jsonb_typeof(m->'id') = 'number'
            )
        )
      order by r.created_at desc
      limit ${limit}`)
  }

  private async fingerprintsOf(botId: string, versions: readonly number[]): Promise<ReadonlyMap<number, string>> {
    if (versions.length === 0) return new Map()
    const rows = await this.database.$queryRaw<{ version: number; fingerprint: string }[]>(Prisma.sql`
      select v.version, ${Prisma.raw(fingerprintSql('v.configuration', 'v.sources'))} as fingerprint
      from bot_versions v where v.bot_id = ${botId}::uuid and v.version = any(${[...versions]})`)
    return new Map(rows.map(({ version, fingerprint }) => [version, fingerprint]))
  }
}
