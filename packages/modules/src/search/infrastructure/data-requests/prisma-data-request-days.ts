import { DATA_REQUEST_PROBLEM_KIND } from '@quaerentor/contracts'
import type { Database } from '../../../database/index.js'
import { type DataRequestCall, type DataRequestDays, dayOf } from '../../application/data-request-ledger.js'

/** The ledger of the users' data requests in the store: a row for each domain and day, counted up by each call. */
export class PrismaDataRequestDays implements DataRequestDays {
  constructor(private readonly database: Database) {}

  async add({ host, at, problem }: DataRequestCall): Promise<void> {
    const day = dayOf(at)
    const failed = problem?.kind === DATA_REQUEST_PROBLEM_KIND.Failed ? 1 : 0
    const refused = problem?.kind === DATA_REQUEST_PROBLEM_KIND.Refused ? 1 : 0
    const last =
      problem === undefined
        ? {}
        : {
            lastProblemAt: at,
            lastKind: problem.kind,
            lastReason: problem.reason,
            lastStatus: problem.status ?? null
          }
    await this.database.dataRequestDay.upsert({
      where: { host_day: { host, day } },
      create: { host, day, calls: 1, failures: failed, refusals: refused, ...last },
      update: {
        calls: { increment: 1 },
        ...(failed > 0 && { failures: { increment: 1 } }),
        ...(refused > 0 && { refusals: { increment: 1 } }),
        ...last
      }
    })
  }

  async deleteBefore(day: Date): Promise<void> {
    await this.database.dataRequestDay.deleteMany({ where: { day: { lt: day } } })
  }
}
