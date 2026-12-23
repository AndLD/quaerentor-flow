import {
  type DataRequestProblemKind,
  type DataRequestReason,
  dataRequestProblemKindSchema,
  dataRequestReasonSchema
} from '@quaerentor/contracts'
import type { Database } from '../../database/index.js'
import type {
  BlockedDomainRecord,
  DataRequestsAdminStore,
  HostTotals
} from '../application/data-requests-admin-store.js'

interface HostRow {
  host: string
  calls: number
  failures: number
  refusals: number
  last_problem_at: Date | null
  last_kind: string | null
  last_reason: string | null
  last_status: number | null
}

/** The ledger and the block list in the store. */
export class PrismaDataRequestsAdminStore implements DataRequestsAdminStore {
  constructor(private readonly database: Database) {}

  async hosts(since: Date, limit: number): Promise<{ hosts: HostTotals[]; total: number }> {
    const rows = await this.database.$queryRaw<HostRow[]>`
      select host,
             sum(calls)::int as calls,
             sum(failures)::int as failures,
             sum(refusals)::int as refusals,
             max(last_problem_at) as last_problem_at,
             (array_agg(last_kind order by last_problem_at desc nulls last))[1] as last_kind,
             (array_agg(last_reason order by last_problem_at desc nulls last))[1] as last_reason,
             (array_agg(last_status order by last_problem_at desc nulls last))[1] as last_status
      from data_request_days
      where day >= ${since}::date
      group by host
      order by sum(failures) + sum(refusals) desc, sum(calls) desc, host
      limit ${limit}`
    const [counted] = await this.database.$queryRaw<{ total: number }[]>`
      select count(distinct host)::int as total from data_request_days where day >= ${since}::date`
    return { hosts: rows.map(totalsOf), total: counted?.total ?? 0 }
  }

  async blocked(): Promise<BlockedDomainRecord[]> {
    const rows = await this.database.blockedDomain.findMany({ orderBy: [{ createdAt: 'desc' }, { domain: 'asc' }] })
    return rows.map(({ domain, createdAt }) => ({ domain, blockedAt: createdAt }))
  }

  async block(domain: string, at: Date): Promise<void> {
    await this.database.blockedDomain.upsert({ where: { domain }, create: { domain, createdAt: at }, update: {} })
  }

  async unblock(domain: string): Promise<boolean> {
    return (await this.database.blockedDomain.deleteMany({ where: { domain } })).count > 0
  }
}

function totalsOf(row: HostRow): HostTotals {
  const kind: DataRequestProblemKind | undefined = dataRequestProblemKindSchema.safeParse(row.last_kind).data
  const reason: DataRequestReason | undefined = dataRequestReasonSchema.safeParse(row.last_reason).data
  return {
    host: row.host,
    calls: row.calls,
    failures: row.failures,
    refusals: row.refusals,
    lastProblem:
      row.last_problem_at === null || kind === undefined || reason === undefined
        ? null
        : { kind, reason, status: row.last_status, at: row.last_problem_at }
  }
}
