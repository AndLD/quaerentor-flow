import { jest } from '@jest/globals'
import { DATA_REQUEST_REASON } from '@quaerentor/contracts'
import { type Logger, type Notice } from '@quaerentor/kernel'
import { DATA_REQUEST_REFUSAL } from '../../../../src/search/domain/data-request.js'
import {
  DATA_REQUEST_NOTICES_PER_DAY,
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
  const told: Notice[] = []
  const ledger = new DataRequestLedger(
    days,
    {
      tellAdmins: (notice) => {
        told.push(notice)
        return Promise.resolve()
      }
    },
    { now: () => now },
    log
  )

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

  it('tells the admins of a call that a guard stopped, once a day for each domain and reason, in the ledger itself, and of no other problem', async () => {
    told.length = 0
    now = NOON
    const refused = { kind: 'refused', reason: 'blocked-domain' } as const
    await ledger.record({ host: 'bad.example', problem: refused })
    await ledger.record({ host: 'bad.example', problem: refused })
    await ledger.record({ host: 'bad.example', problem: { kind: 'refused', reason: 'timeout' } })
    await ledger.record({ host: 'other.example', problem: refused })
    await ledger.record({ host: 'down.example', problem: { kind: 'failed', reason: 'status', status: 500 } })
    await ledger.record({ host: 'fine.example' })
    now = new Date(NOON.getTime() + DAY_MS)
    await ledger.record({ host: 'bad.example', problem: refused })

    expect(told.map(({ kind, params, key }) => [kind, params, key])).toEqual([
      [
        'admin.data_request_blocked',
        { name: 'bad.example', reason: 'blocked-domain' },
        'admin.data_request_blocked:bad.example:blocked-domain:2026-12-20'
      ],
      [
        'admin.data_request_blocked',
        { name: 'bad.example', reason: 'timeout' },
        'admin.data_request_blocked:bad.example:timeout:2026-12-20'
      ],
      [
        'admin.data_request_blocked',
        { name: 'other.example', reason: 'blocked-domain' },
        'admin.data_request_blocked:other.example:blocked-domain:2026-12-20'
      ],
      [
        'admin.data_request_blocked',
        { name: 'bad.example', reason: 'blocked-domain' },
        'admin.data_request_blocked:bad.example:blocked-domain:2026-12-21'
      ]
    ])
  })

  it('counts the subdomains of one registrable domain together: one notice a day for them all', async () => {
    told.length = 0
    now = new Date('2026-12-22T12:00:00Z')
    const refused = { kind: 'refused', reason: 'forbidden-address' } as const
    for (const sub of ['a', 'b', 'c.d', 'www'])
      await ledger.record({ host: `${sub}.evil.example.co.uk`, problem: refused })
    await ledger.record({ host: 'evil.example.co.uk', problem: refused })

    expect(told.map(({ params, key }) => [params, key])).toEqual([
      [
        { name: 'example.co.uk', reason: 'forbidden-address' },
        'admin.data_request_blocked:example.co.uk:forbidden-address:2026-12-22'
      ]
    ])
  })

  it("tells at most a day's cap of notices, holds the rest back and tells how many more domains on the first call of the next day", async () => {
    told.length = 0
    now = new Date('2026-12-23T08:00:00Z')
    const refused = { kind: 'refused', reason: 'blocked-domain' } as const
    const total = DATA_REQUEST_NOTICES_PER_DAY + 3
    for (let index = 0; index < total; index += 1)
      await ledger.record({ host: `sub.host${String(index)}.example`, problem: refused })
    // A domain held back, called again, is still one of the held back, and a domain already told adds nothing
    await ledger.record({ host: `x.host${String(total - 1)}.example`, problem: refused })
    await ledger.record({ host: 'host0.example', problem: refused })
    expect(told).toHaveLength(DATA_REQUEST_NOTICES_PER_DAY)

    now = new Date('2026-12-24T00:01:00Z')
    await ledger.record({ host: 'fine.example' })
    expect(told).toHaveLength(DATA_REQUEST_NOTICES_PER_DAY + 1)
    expect(told.at(-1)).toEqual({
      kind: 'admin.data_request_blocked',
      params: { more: 3, day: '2026-12-23' },
      key: 'admin.data_request_blocked:more:2026-12-23'
    })

    // A day with nothing held back tells nothing at its end
    now = new Date('2026-12-25T00:01:00Z')
    await ledger.record({ host: 'fine.example' })
    expect(told).toHaveLength(DATA_REQUEST_NOTICES_PER_DAY + 1)
  })

  it('never fails the request it counts: a store that is down is logged', async () => {
    days.failing = true
    await expect(ledger.record({ host: 'c.example' })).resolves.toBeUndefined()
    expect(warnings).toEqual([{ error: 'the store is down' }])
    warnings.length = 0
    days.add = jest.fn<DataRequestDays['add']>().mockRejectedValue('gone')
    await expect(ledger.record({ host: 'c.example' })).resolves.toBeUndefined()
    expect(warnings).toEqual([{ error: 'gone' }])
  })
})
