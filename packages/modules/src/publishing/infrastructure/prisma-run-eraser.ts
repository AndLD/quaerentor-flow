import { VERSION_AUTHOR } from '@quaerentor/contracts'
import {
  FINISHED_RUN_STATES,
  LIBRARY_KIND,
  outletDomainOf,
  RUN_STATE,
  UNPUBLISHED_TRIGGERS,
  type RunState,
  type RunTrigger
} from '@quaerentor/kernel'
import { reconcileSources } from '../../bot-versions/index.js'
import type { Database } from '../../database/index.js'
import { Prisma } from '../../generated/prisma/client.js'
import { KEPT_FATES } from '../../runs/index.js'
import type { EraseOutcome, RunEraser, RunToErase } from '../application/run-eraser.js'

type Transaction = Prisma.TransactionClient

/** The domain of each outlet a run added, split by what happens to it. */
interface OutletsOfRun {
  readonly goes: readonly { readonly entryId: string; readonly domain: string }[]
  readonly stays: readonly { readonly entryId: string; readonly domain: string }[]
}

const UNFINISHED: RunState[] = Object.values(RUN_STATE).filter((state) => !FINISHED_RUN_STATES.includes(state))

/** In how many runs of the bot, but the one that is cleared (if any), the selection kept items of each outlet's domain, and in which topics. */
async function keptWithout(
  database: Database | Transaction,
  botId: string,
  runId?: string
): Promise<Map<string, { runs: Set<string>; topics: Set<string> }>> {
  const rows = await database.runCandidate.groupBy({
    by: ['source', 'runId', 'keptTopicId', 'keptPartId'],
    where: {
      ...(runId !== undefined && { runId: { not: runId } }),
      run: { botId, trigger: { notIn: [...UNPUBLISHED_TRIGGERS] } },
      fate: { in: [...KEPT_FATES] }
    }
  })
  const byDomain = new Map<string, { runs: Set<string>; topics: Set<string> }>()
  for (const { source, runId: kept, keptTopicId, keptPartId } of rows) {
    const domain = outletDomainOf(source)
    const entry = byDomain.get(domain) ?? { runs: new Set<string>(), topics: new Set<string>() }
    entry.runs.add(kept)
    if (keptTopicId !== null) entry.topics.add(keptPartId === null ? keptTopicId : `${keptTopicId}/${keptPartId}`)
    byDomain.set(domain, entry)
  }
  return byDomain
}

/**
 * The outlets a run added: one that an admin has changed since (reviewed, or its feed chosen by hand) stays, and so does one that the other
 * runs alone would have added.
 */
async function outletsOf(
  database: Database | Transaction,
  botId: string,
  runId: string,
  minKeptRuns: number
): Promise<OutletsOfRun> {
  const uses = await database.libraryUse.findMany({
    where: { botId, foundByRun: runId },
    include: { entry: { select: { address: true, reviewedAt: true, feedByHand: true } } },
    orderBy: { entry: { address: 'asc' } }
  })
  const others = await keptWithout(database, botId, runId)
  const goes: { entryId: string; domain: string }[] = []
  const stays: { entryId: string; domain: string }[] = []
  for (const { entryId, entry } of uses) {
    const place = { entryId, domain: entry.address }
    const changed = entry.reviewedAt !== null || entry.feedByHand
    const alone = (others.get(outletDomainOf(entry.address))?.runs.size ?? 0) >= minKeptRuns
    ;(changed || alone ? stays : goes).push(place)
  }
  return { goes, stays }
}

/** The tables that still hold something with the run's id. */
async function placesOf(database: Database | Transaction, runId: string): Promise<string[]> {
  const counts = await Promise.all([
    database.run.count({ where: { id: runId } }),
    database.runCandidate.count({ where: { runId } }),
    database.item.count({ where: { runId } }),
    database.writtenPost.count({ where: { runId } }),
    database.runFixedItem.count({ where: { runId } }),
    database.delivery.count({ where: { runId } }),
    database.readerDelivery.count({ where: { runId } }),
    database.readerSending.count({ where: { runId } }),
    database.libraryUse.count({ where: { foundByRun: runId } })
  ])
  const names = [
    'runs',
    'run_candidates',
    'items',
    'written_posts',
    'run_fixed_items',
    'deliveries',
    'reader_deliveries',
    'reader_sendings',
    'library_uses'
  ]
  return names.filter((_name, index) => (counts[index] ?? 0) > 0)
}

/** What a run left in the store, read and deleted by Prisma. */
export class PrismaRunEraser implements RunEraser {
  constructor(private readonly database: Database) {}

  async read(runId: string, minKeptRuns: number): Promise<RunToErase | null> {
    const run = await this.database.run.findUnique({ where: { id: runId } })
    if (run === null) return null
    const [candidates, items, newer, outlets] = await Promise.all([
      this.database.runCandidate.count({ where: { runId } }),
      this.database.item.count({ where: { runId } }),
      this.database.run.count({ where: { botId: run.botId, createdAt: { gt: run.createdAt } } }),
      outletsOf(this.database, run.botId, runId, minKeptRuns)
    ])
    return {
      runId,
      botId: run.botId,
      state: run.state as RunState,
      trigger: run.trigger as RunTrigger,
      createdAt: run.createdAt,
      isNewest: newer === 0,
      candidates,
      items,
      outlets: { goes: outlets.goes.map(({ domain }) => domain), stays: outlets.stays.map(({ domain }) => domain) }
    }
  }

  async busy(runId: string): Promise<boolean> {
    const run = await this.database.run.findUnique({ where: { id: runId }, select: { botId: true } })
    if (run === null) return false
    return (await this.database.run.count({ where: { botId: run.botId, state: { in: UNFINISHED } } })) > 0
  }

  async erase(runId: string, minKeptRuns: number): Promise<EraseOutcome> {
    const outcome = await this.database.$transaction((transaction) => this.eraseIn(transaction, runId, minKeptRuns))
    if (!('erased' in outcome)) return outcome
    return { ...outcome, left: await placesOf(this.database, runId) }
  }

  private async eraseIn(transaction: Transaction, runId: string, minKeptRuns: number): Promise<EraseOutcome> {
    // The bot's user now, who may not be the one the run was counted to: the bot was handed over since (task 22.6)
    const run = await transaction.run.findUnique({
      where: { id: runId },
      select: { botId: true, bot: { select: { userId: true } } }
    })
    if (run === null) return { refused: 'not-found' }
    const { botId, bot } = run
    const { userId } = bot
    // Record 0002, rule 1: the user's row, then the bot's, as a start of a run takes them, so that none starts in between
    await transaction.$queryRaw`select id from users where id = ${userId}::uuid for update`
    await transaction.$queryRaw`select id from bots where id = ${botId}::uuid for update`
    if ((await transaction.run.count({ where: { botId, state: { in: UNFINISHED } } })) > 0)
      return { refused: 'running' }
    const outlets = await outletsOf(transaction, botId, runId, minKeptRuns)
    const removed = await transaction.libraryUse.deleteMany({
      where: { botId, foundByRun: runId, entryId: { in: outlets.goes.map(({ entryId }) => entryId) } }
    })
    // The sites that the erased run had found are an automatic change of the bot: a version of its own (I-202), written under the same hold of the bot's row
    if (removed.count > 0)
      await reconcileSources(transaction, botId, { author: VERSION_AUTHOR.Service, at: new Date() })
    // An outlet that stays is the bot's own now
    await transaction.libraryUse.updateMany({ where: { botId, foundByRun: runId }, data: { foundByRun: null } })
    const posts = await transaction.writtenPost.deleteMany({ where: { runId } })
    const deliveries = await transaction.delivery.deleteMany({ where: { runId } })
    // What the readers got of the run goes with it; the count of deliveries is the channels' and the readers' together
    const readerDeliveries = await transaction.readerDelivery.deleteMany({ where: { runId } })
    await transaction.readerSending.deleteMany({ where: { runId } })
    const fixedItems = await transaction.runFixedItem.deleteMany({ where: { runId } })
    const items = await transaction.item.deleteMany({ where: { runId } })
    const candidates = await transaction.runCandidate.deleteMany({ where: { runId } })
    await transaction.run.delete({ where: { id: runId } })
    await this.countAgain(transaction, botId)
    return {
      erased: {
        posts: posts.count,
        deliveries: deliveries.count + readerDeliveries.count,
        fixedItems: fixedItems.count,
        items: items.count,
        candidates: candidates.count,
        outlets: { removed: removed.count, kept: outlets.stays.length }
      },
      left: []
    }
  }

  async emptyUnpublishedBefore(before: Date, at: Date): Promise<number> {
    // A channel test is one of them (I-151): its post is emptied by the same rule, and the bot's retention still takes its message from the
    // channel; a run that works keeps what it writes. The runs are chosen by the database, not by a list of ids, which a store of many test
    // runs would make longer than a statement may be.
    const old = Prisma.sql`select id from runs where trigger in (${Prisma.join([...UNPUBLISHED_TRIGGERS])})
      and created_at < ${before} and state not in (${Prisma.join(UNFINISHED)})`
    const [posts] = await this.database.$transaction([
      this.database
        .$executeRaw`update written_posts set blocks = '[]'::jsonb, media = null, generated_text = null, deleted_at = ${at}
        where deleted_at is null and run_id in (${old})`,
      this.database.$executeRaw`delete from run_candidates where run_id in (${old})`,
      this.database.$executeRaw`delete from run_fixed_items where run_id in (${old})`
    ])
    return posts
  }

  /** How often each outlet of the bot was kept, and in which topics, counted again from the records of the runs that are left. */
  private async countAgain(transaction: Transaction, botId: string): Promise<void> {
    const kept = await keptWithout(transaction, botId)
    const uses = await transaction.libraryUse.findMany({
      where: { botId, entry: { kind: { in: [LIBRARY_KIND.Outlet, LIBRARY_KIND.Domain] } } },
      select: { entryId: true, entry: { select: { address: true } } }
    })
    for (const { entryId, entry } of uses) {
      const now = kept.get(outletDomainOf(entry.address))
      await transaction.libraryUse.update({
        where: { entryId_botId: { entryId, botId } },
        data: { keptRuns: now?.runs.size ?? 0, topics: [...(now?.topics ?? [])].sort() }
      })
    }
  }
}
