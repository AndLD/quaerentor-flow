import type { Maintenance } from '../domain/maintenance.js'

export interface MaintenanceRepository {
  /** The maintenance mode, or nothing when it was never set. */
  read(): Promise<Maintenance | null>
  save(maintenance: Maintenance): Promise<void>
}
