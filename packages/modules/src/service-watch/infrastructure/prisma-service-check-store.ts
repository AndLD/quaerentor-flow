import type { ServiceCheckReason } from '@quaerentor/contracts'
import type { Database } from '../../database/index.js'
import type { ServiceCheckStore } from '../application/service-check-store.js'

export class PrismaServiceCheckStore implements ServiceCheckStore {
  constructor(private readonly database: Database) {}

  async record(target: string, at: Date, reason: ServiceCheckReason | null): Promise<void> {
    const change = reason === null ? { okAt: at } : { badAt: at, reason }
    await this.database.serviceCheck.upsert({ where: { target }, create: { target, ...change }, update: change })
  }
}
