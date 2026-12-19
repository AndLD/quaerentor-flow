import type { Database } from '../../database/index.js'
import type { MaintenanceRepository } from '../application/maintenance-repository.js'
import type { Maintenance } from '../domain/maintenance.js'

const ROW_ID = 1

export class PrismaMaintenanceRepository implements MaintenanceRepository {
  constructor(private readonly database: Database) {}

  async read(): Promise<Maintenance | null> {
    const row = await this.database.maintenance.findUnique({ where: { id: ROW_ID } })
    return row && { enabled: row.enabled, updatedAt: row.updatedAt }
  }

  async save({ enabled, updatedAt }: Maintenance): Promise<void> {
    await this.database.maintenance.upsert({
      where: { id: ROW_ID },
      create: { id: ROW_ID, enabled, updatedAt },
      update: { enabled, updatedAt }
    })
  }
}
