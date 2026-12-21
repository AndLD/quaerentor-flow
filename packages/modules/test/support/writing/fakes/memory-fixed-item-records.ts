import {
  type FixedItemOutcome,
  type FixedItemRecords,
  itemIdOf
} from '../../../../src/writing/application/fixed-items/fixed-item-records.js'

/** The outcomes of the fixed items of the runs in memory; the first record of an item stays. */
export class MemoryFixedItemRecords implements FixedItemRecords {
  readonly saved = new Map<string, Map<string, FixedItemOutcome>>()

  ofRun(runId: string): Promise<ReadonlyMap<string, FixedItemOutcome>> {
    return Promise.resolve(new Map(this.saved.get(runId)))
  }

  clear(runId: string): Promise<void> {
    this.saved.delete(runId)
    return Promise.resolve()
  }

  save({ runId }: { readonly runId: string }, outcome: FixedItemOutcome): Promise<void> {
    const ofRun = this.saved.get(runId) ?? new Map<string, FixedItemOutcome>()
    if (!ofRun.has(itemIdOf(outcome))) ofRun.set(itemIdOf(outcome), outcome)
    this.saved.set(runId, ofRun)
    return Promise.resolve()
  }
}
