import { z } from 'zod'

// The maintenance mode of the website (task 14.6): an admin starts it at once or schedules it, and ends or cancels it; the pages and the API read its state.

/** Where the maintenance is: none, announced for a time to come, or on. */
export const MAINTENANCE_STATUS = { Off: 'off', Scheduled: 'scheduled', Active: 'active' } as const

export type MaintenanceStatus = (typeof MAINTENANCE_STATUS)[keyof typeof MAINTENANCE_STATUS]

/** The longest a maintenance may be announced ahead, so that a slip of a year in a date is refused. */
export const MAINTENANCE_MAX_ANNOUNCE_DAYS = 60

/** What everyone may know of the maintenance: its state, when it starts and when it is expected to end. */
export const maintenanceStateSchema = z.object({
  status: z.enum(MAINTENANCE_STATUS),
  /** When it starts (started, for a maintenance that is on); nothing when there is none. */
  startsAt: z.iso.datetime().nullable(),
  /** When it is expected to end, when an admin named a time; the maintenance ends when an admin ends it, not at this time. */
  expectedEnd: z.iso.datetime().nullable()
})

/** What an admin sets: when it starts (nothing: at once), and when it is expected to end (nothing: no time is told). */
export const startMaintenanceSchema = z.strictObject({
  startsAt: z.iso.datetime().nullish(),
  expectedEnd: z.iso.datetime().nullish(),
  /** The box "Also by email" (I-253): none follows the switch of the emails to every user; the choice holds for every stage of this maintenance. */
  alsoByEmail: z.boolean().optional()
})

export type MaintenanceState = z.infer<typeof maintenanceStateSchema>
export type StartMaintenance = z.infer<typeof startMaintenanceSchema>
