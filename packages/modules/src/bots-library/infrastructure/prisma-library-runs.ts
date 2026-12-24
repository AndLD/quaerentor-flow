import { DIGEST_CHANNEL } from '@quaerentor/contracts'
import { CANDIDATE_FATE, DELIVERY_STATE, publishes, RUN_STATE, RUN_TRIGGER, type RunState } from '@quaerentor/kernel'
import type { Database } from '../../database/index.js'
import type { LibraryRuns, StoredPublicRun } from '../application/library-runs.js'

/** The triggers of the runs that count for the library: the bot's own, by its schedule or started by hand. */
const REAL_TRIGGERS: readonly string[] = Object.values(RUN_TRIGGER).filter(publishes)

/**
 * The states of a finished run that did the bot's work: its search ran. A run refused at its start (skipped) or cleared by an admin did not, and
 * one that is still on its way is not finished.
 */
const LAST_RUN_STATES: readonly RunState[] = [
  RUN_STATE.Published,
  RUN_STATE.AwaitingReview,
  RUN_STATE.Discarded,
  RUN_STATE.Expired,
  RUN_STATE.Rejected,
  RUN_STATE.NotDelivered,
  RUN_STATE.Failed
]

/** The deliveries that hold a post a channel has: sent, in part or whole, and not taken down. */
const IN_CHANNEL: readonly string[] = [DELIVERY_STATE.Delivered, DELIVERY_STATE.Partly]

/** How many of the newest published runs are looked at to find those whose post is still in a channel: a few taken down do not empty the list. */
const SCANNED_RUNS = 15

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

/** The runs of the bots library (task 25.4), over the runs, their candidates and their deliveries; it only reads. */
export class PrismaLibraryRuns implements LibraryRuns {
  constructor(private readonly database: Database) {}

  async lastRunOf(botIds: readonly string[]): Promise<ReadonlyMap<string, Date>> {
    if (botIds.length === 0) return new Map()
    const rows = await this.database.run.groupBy({
      by: ['botId'],
      where: { botId: { in: [...botIds] }, trigger: { in: [...REAL_TRIGGERS] }, state: { in: [...LAST_RUN_STATES] } },
      _max: { createdAt: true }
    })
    return new Map(rows.flatMap(({ botId, _max }) => (_max.createdAt === null ? [] : [[botId, _max.createdAt]])))
  }

  async publishedRuns(botId: string, limit: number): Promise<readonly StoredPublicRun[]> {
    const runs = await this.database.run.findMany({
      where: { botId, trigger: { in: [...REAL_TRIGGERS] }, state: RUN_STATE.Published },
      orderBy: { createdAt: 'desc' },
      take: SCANNED_RUNS,
      select: { id: true, createdAt: true }
    })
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
      channels
    }))
  }
}
