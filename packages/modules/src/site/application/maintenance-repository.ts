import type { Maintenance } from '../domain/maintenance.js'

export interface MaintenanceRepository {
  /** The maintenance, or nothing when there is none. */
  read(): Promise<Maintenance | null>
  /** Keeps a maintenance in place of any other. */
  save(maintenance: Maintenance): Promise<void>
  /** Marks that the users were told the maintenance of this setting started. */
  markStartTold(setAt: Date): Promise<void>
  /** Removes the maintenance, when it is the one of this setting; false when it was ended already or replaced. */
  clear(setAt: Date, at: Date): Promise<boolean>
}
