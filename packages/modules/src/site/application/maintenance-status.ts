import { MAINTENANCE_STATUS, type MaintenanceStatus } from '@quaerentor/contracts'
import type { Maintenance } from '../domain/maintenance.js'

/** Where a maintenance is at a time: announced while its start is ahead, on from then. */
export const statusOf = (maintenance: Maintenance | null, now: Date): MaintenanceStatus =>
  maintenance === null
    ? MAINTENANCE_STATUS.Off
    : maintenance.startsAt.getTime() > now.getTime()
      ? MAINTENANCE_STATUS.Scheduled
      : MAINTENANCE_STATUS.Active
