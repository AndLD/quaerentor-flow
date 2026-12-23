import { DATA_REQUEST_REASON } from '@quaerentor/contracts'
import type { Logger } from '@quaerentor/kernel'
import { DATA_REQUEST_REFUSAL } from '../../../../src/search/domain/data-request.js'
import {
  type DataRequestCall,
  type DataRequestDays,
  DataRequestLedger,
  dayOf
} from '../../../../src/search/application/data-request-ledger.js'

const DAY_MS = 24 * 60 * 60 * 1000
const NOON = new Date('2026-12-20T12:00:00Z')

class MemoryDays implements DataRequestDays {
  readonly added: DataRequestCall[] = []
  readonly pruned: Date[] = []
  failing = false

  add(call: DataRequestCall): Promise<void> {
    if (this.failing) return Promise.reject(new Error('the store is down'))
    this.added.push(call)
    return Promise.resolve()
  }

  deleteBefore(day: Date): Promise<void> {
    this.pruned.push(day)
    return Promise.resolve()
  }
}

describe('the ledger of the users data requests', () => {
  let now = NOON
  const days = new MemoryDays()
  const warnings: unknown[] = []
  const log: Logger = {
    debug: () => undefined,
    info: () => undefined,
    warn: (fields) => {
      warnings.push(fields)
    },
    error: () => undefined
  }
  const ledger = new DataRequestLedger(days, { now: () => now }, log)

  it('has a reason for every refusal of a guard', () => {
    for (const refusal of Object.values(DATA_REQUEST_REFUSAL)) {
      expect(Object.values(DATA_REQUEST_REASON)).toContain(refusal)
    }
  })

  it('starts the UTC day at midnight', () => {
    expect(dayOf(NOON)).toEqual(new Date('2026-12-20T00:00:00Z'))
  })

  it('counts a call at the moment it is told, and forgets the days past once a day: the first 30 days stay', async () => {
    await ledger.record({ host: 'a.example' })
    await ledger.record({ host: 'a.example', problem: { kind: 'failed', reason: 'no-answer' } })
    expect(days.added).toEqual([
      { host: 'a.example', at: NOON },
      { host: 'a.example', at: NOON, problem: { kind: 'failed', reason: 'no-answer' } }
    ])
    expect(days.pruned).toEqual([new Date(dayOf(NOON).getTime() - 29 * DAY_MS)])

    now = new Date(NOON.getTime() + DAY_MS)
    await ledger.record({ host: 'b.example' })
    expect(days.pruned).toHaveLength(2)
    expect(days.pruned[1]).toEqual(new Date(dayOf(now).getTime() - 29 * DAY_MS))
  })

  it('never fails the request it counts: a store that is down is logged', async () => {
    days.failing = true
    await expect(ledger.record({ host: 'c.example' })).resolves.toBeUndefined()
    expect(warnings).toEqual([{ error: 'the store is down' }])
  })
})
