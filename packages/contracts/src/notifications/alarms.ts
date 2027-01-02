import type { QueueDefinition } from '@quaerentor/kernel/terms'
import { z } from 'zod'

/** A message for the alarm chat (task 15.7): its words are written by whoever saw the event. */
export const alarmJobSchema = z.object({
  text: z.string().min(1),
  /** The page of the admin area that the message leads to, with no language (`/admin/support/incidents/{id}`); the admin area's own page when none. */
  path: z
    .string()
    .regex(/^\/admin(\/[A-Za-z0-9_-]+)*$/u)
    .optional()
})
export type AlarmJob = z.infer<typeof alarmJobSchema>

/** The queue of the alarm chat's messages, which the API consumes: only it holds the chat's token. */
export const alarmQueue: QueueDefinition<AlarmJob> = {
  name: 'alarms',
  parse: (value) => alarmJobSchema.parse(value)
}

/** The repeated look at the service for what the admins must hear of. */
export const ADMIN_WATCH_TASK = { Look: 'look' } as const

export const adminWatchJobSchema = z.object({ task: z.enum(ADMIN_WATCH_TASK) })
export type AdminWatchJob = z.infer<typeof adminWatchJobSchema>

/** The queue of that look, which the API consumes. */
export const adminWatchQueue: QueueDefinition<AdminWatchJob> = {
  name: 'admin-watch',
  parse: (value) => adminWatchJobSchema.parse(value)
}
