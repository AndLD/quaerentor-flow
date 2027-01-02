import type { Database } from '../../database/index.js'
import type { MaintenanceRepository } from '../application/maintenance-repository.js'
import type { Maintenance } from '../domain/maintenance.js'

const ROW_ID = 1

export class PrismaMaintenanceRepository implements MaintenanceRepository {
  constructor(private readonly database: Database) {}

  async read(): Promise<Maintenance | null> {
    const row = await this.database.maintenance.findUnique({ where: { id: ROW_ID } })
    return row?.startsAt == null
      ? null
      : {
          startsAt: row.startsAt,
          expectedEnd: row.expectedEnd,
          startTold: row.startTold,
          setAt: row.updatedAt,
          emailChoice: row.emailChoice
        }
  }

  async save({ startsAt, expectedEnd, startTold, setAt, emailChoice }: Maintenance): Promise<void> {
    await this.database.maintenance.upsert({
      where: { id: ROW_ID },
      create: { id: ROW_ID, startsAt, expectedEnd, startTold, updatedAt: setAt, emailChoice },
      update: { startsAt, expectedEnd, startTold, updatedAt: setAt, emailChoice }
    })
  }

  async markStartTold(setAt: Date): Promise<void> {
    await this.database.maintenance.updateMany({
      where: { id: ROW_ID, updatedAt: setAt, startsAt: { not: null } },
      data: { startTold: true }
    })
  }

  async clear(setAt: Date, at: Date): Promise<boolean> {
    const { count } = await this.database.maintenance.updateMany({
      where: { id: ROW_ID, updatedAt: setAt, startsAt: { not: null } },
      data: { startsAt: null, expectedEnd: null, startTold: false, updatedAt: at, emailChoice: null }
    })
    return count > 0
  }
}
