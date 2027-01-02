import { INCIDENT_SOURCE, type IncidentSignal, type QueueDefinition } from '@quaerentor/kernel/terms'
import { z } from 'zod'

// An incident (record 0010, the specification's page on support): its severities, its statuses, the rules of its grouping and its clean-up, and the
// queue through which the other modules tell of failures. Task 18.1 names them; task 18.3 adds the shapes of the incidents here, and task 18.4 those
// of the admins' board.

/** The severities, highest first: the rules give one, an admin may change it by hand, and no language model ever does. */
export const INCIDENT_SEVERITY = { Critical: 'critical', High: 'high', Medium: 'medium', Low: 'low' } as const

export const incidentSeveritySchema = z.enum(INCIDENT_SEVERITY)
export type IncidentSeverity = z.infer<typeof incidentSeveritySchema>

/** An incident is open while it repeats; it closes by itself after `quietHours` with no repeat. */
export const INCIDENT_STATUS = { Open: 'open', Closed: 'closed' } as const

export const incidentStatusSchema = z.enum(INCIDENT_STATUS)
export type IncidentStatus = z.infer<typeof incidentStatusSchema>

export const incidentSourceSchema = z.enum(INCIDENT_SOURCE)

/**
 * The numbers of the specification: the quiet hours that close an incident, the days within which its return opens it again, the users within the
 * hour that make many, and the days after its end when the clean-up deletes a closed one, while an admin has not changed them (task 18.4).
 */
export const INCIDENT_RULES = {
  quietHours: 24,
  reopenDays: 7,
  manyUsers: 3,
  manyUsersWithinMinutes: 60,
  cleanupDays: 90
} as const

/** What the clean-up of the closed incidents may be set to by an admin: on or off, and its days. */
export const incidentCleanupSchema = z.strictObject({ enabled: z.boolean(), days: z.int().min(1).max(3650) })
export type IncidentCleanup = z.infer<typeof incidentCleanupSchema>

/** The words of a fingerprint: a name or a pattern of a route, never a sentence, so a user's text cannot pass for one. */
const FINGERPRINT_WORD = /^[\w.:/{}-]+$/

const signalSchema = z.strictObject({
  source: incidentSourceSchema,
  kind: z.string().max(200).regex(FINGERPRINT_WORD),
  place: z.string().max(500).regex(FINGERPRINT_WORD),
  userId: z.uuid().optional(),
  botId: z.uuid().optional(),
  sentryIssue: z.string().max(200).regex(FINGERPRINT_WORD).optional(),
  at: z.coerce.date()
}) satisfies z.ZodType<IncidentSignal>

/** The jobs of the support: `record` one failure that a module told of, and `sweep` every few minutes (the quiet incidents closed, the clean-up). */
export const SUPPORT_TASK = { Record: 'record', Sweep: 'sweep' } as const

export const supportJobSchema = z.discriminatedUnion('task', [
  z.strictObject({ task: z.literal(SUPPORT_TASK.Record), signal: signalSchema }),
  z.strictObject({ task: z.literal(SUPPORT_TASK.Sweep) })
])
export type SupportJob = z.infer<typeof supportJobSchema>

/** The queue of those jobs, which the API consumes; a module that sends to it waits for nothing. */
export const supportQueue: QueueDefinition<SupportJob> = {
  name: 'support',
  parse: (value) => supportJobSchema.parse(value)
}
