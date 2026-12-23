import { DataRequestsAdmin } from '../../../src/admin-data-requests/application/data-requests-admin.js'
import type {
  BlockedDomainRecord,
  DataRequestsAdminStore,
  HostTotals
} from '../../../src/admin-data-requests/application/data-requests-admin-store.js'

const NOW = new Date('2026-12-23T10:30:00Z')

class MemoryStore implements DataRequestsAdminStore {
  asked: { since: Date; limit: number }[] = []
  list: BlockedDomainRecord[] = []
  constructor(private readonly totals: HostTotals[] = []) {}

  hosts(since: Date, limit: number): Promise<{ hosts: HostTotals[]; total: number }> {
    this.asked.push({ since, limit })
    return Promise.resolve({ hosts: this.totals, total: this.totals.length })
  }

  blocked(): Promise<BlockedDomainRecord[]> {
    return Promise.resolve(this.list)
  }

  block(domain: string, at: Date): Promise<void> {
    if (!this.list.some((known) => known.domain === domain)) this.list = [{ domain, blockedAt: at }, ...this.list]
    return Promise.resolve()
  }

  unblock(domain: string): Promise<boolean> {
    const had = this.list.some((known) => known.domain === domain)
    this.list = this.list.filter((known) => known.domain !== domain)
    return Promise.resolve(had)
  }
}

const totals = (host: string, lastProblem: HostTotals['lastProblem'] = null): HostTotals => ({
  host,
  calls: 4,
  failures: lastProblem === null ? 0 : 1,
  refusals: 0,
  lastProblem
})

describe('the data requests of the users in the admin area', () => {
  it('reads the last 30 days, and marks a domain blocked when it or one above it is on the list', async () => {
    const store = new MemoryStore([
      totals('api.bad.example', { kind: 'failed', reason: 'status', status: 500, at: NOW }),
      totals('good.example')
    ])
    const admin = new DataRequestsAdmin(store, { now: () => NOW })
    await admin.block('bad.example')

    const list = await admin.hosts()
    expect(store.asked).toEqual([{ since: new Date('2026-11-24T00:00:00Z'), limit: 200 }])
    expect(list).toMatchObject({ days: 30, total: 2 })
    expect(list.hosts.map(({ host, blocked }) => [host, blocked])).toEqual([
      ['api.bad.example', true],
      ['good.example', false]
    ])
    expect(list.hosts[0]?.lastProblem).toEqual({ kind: 'failed', reason: 'status', status: 500, at: NOW.toISOString() })
  })

  it('keeps a domain as it is read from a name or an address, once, and refuses a text that is no domain', async () => {
    const admin = new DataRequestsAdmin(new MemoryStore(), { now: () => NOW })
    await admin.block('  Example.COM. ')
    await admin.block('https://www.other.example/a/path?q=1')
    const list = await admin.block('example.com')
    expect(list?.domains.map(({ domain }) => domain)).toEqual(['www.other.example', 'example.com'])
    expect(await admin.block('two words')).toBeNull()
    expect(await admin.block('http://')).toBeNull()
    expect(await admin.block('bad name.example')).toBeNull()
  })

  it('takes a domain off the list, and says so when it was not on it', async () => {
    const admin = new DataRequestsAdmin(new MemoryStore(), { now: () => NOW })
    await admin.block('example.com')
    expect((await admin.unblock('example.com'))?.domains).toEqual([])
    expect(await admin.unblock('example.com')).toBeNull()
  })
})
