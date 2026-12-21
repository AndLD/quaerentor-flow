import type { Database } from '../../database/index.js'
import type { Prisma } from '../../generated/prisma/client.js'
import {
  type FixedItemOutcome,
  type FixedItemRecords,
  itemIdOf
} from '../application/fixed-items/fixed-item-records.js'
import type { FilledFixedItem } from '../domain/fixed-item.js'

/** The outcomes of the fixed items of the runs in the store. */
export class PrismaFixedItemRecords implements FixedItemRecords {
  constructor(
    private readonly database: Database,
    private readonly clock: { now(): Date }
  ) {}

  async ofRun(runId: string): Promise<ReadonlyMap<string, FixedItemOutcome>> {
    const rows = await this.database.runFixedItem.findMany({ where: { runId } })
    return new Map(
      rows.map((row): [string, FixedItemOutcome] => [
        row.itemId,
        row.reason === null
          ? { filled: row.filled as unknown as FilledFixedItem }
          : { failed: { itemId: row.itemId, reason: row.reason } }
      ])
    )
  }

  async clear(runId: string): Promise<void> {
    await this.database.runFixedItem.deleteMany({ where: { runId } })
  }

  async save(
    { runId, botId }: { readonly runId: string; readonly botId: string },
    outcome: FixedItemOutcome
  ): Promise<void> {
    const outcomeFields =
      'filled' in outcome
        ? { filled: outcome.filled as unknown as Prisma.InputJsonValue }
        : { reason: outcome.failed.reason }
    await this.database.runFixedItem.createMany({
      data: [{ runId, itemId: itemIdOf(outcome), botId, createdAt: this.clock.now(), ...outcomeFields }],
      skipDuplicates: true
    })
  }
}
