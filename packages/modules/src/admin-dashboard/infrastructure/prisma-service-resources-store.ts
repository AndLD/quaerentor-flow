import { SERVICE_CHECK_REASON, type ServiceCheck, type ServiceCheckReason } from '@quaerentor/contracts'
import { RUN_TRIGGER } from '@quaerentor/kernel'
import type { Database } from '../../database/index.js'
import type { ServiceResourcesStore } from '../application/service-resources.js'
import type { FunnelUser, TestRunOfDay } from '../application/service-figures.js'

const REASONS: readonly string[] = Object.values(SERVICE_CHECK_REASON)

export class PrismaServiceResourcesStore implements ServiceResourcesStore {
  constructor(private readonly database: Database) {}

  async checks(): Promise<Map<string, ServiceCheck>> {
    const rows = await this.database.serviceCheck.findMany()
    return new Map(
      rows.map(({ target, okAt, badAt, reason }) => [
        target,
        {
          okAt: okAt?.toISOString() ?? null,
          badAt: badAt?.toISOString() ?? null,
          reason: reason !== null && REASONS.includes(reason) ? (reason as ServiceCheckReason) : null
        }
      ])
    )
  }

  testRunsSince(since: Date): Promise<TestRunOfDay[]> {
    return this.database.run.findMany({
      where: { trigger: RUN_TRIGGER.Test, createdAt: { gte: since } },
      select: { createdAt: true, state: true, skipReason: true }
    })
  }

  async signUpsSince(since: Date): Promise<FunnelUser[]> {
    const users = await this.database.user.findMany({
      where: { createdAt: { gte: since } },
      select: { createdAt: true, setupMarks: { select: { step: true, at: true } } }
    })
    return users.map(({ createdAt, setupMarks }) => ({ createdAt, marks: setupMarks }))
  }
}
