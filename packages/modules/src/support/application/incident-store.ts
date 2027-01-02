import type { IncidentCleanup, IncidentSeverity, IncidentStatus } from '@quaerentor/contracts'
import type { IncidentSignal, IncidentSource } from '@quaerentor/kernel'
import type { SeverityFacts } from './incident-rules.js'

/** How a failure was counted: on a new incident, on a closed one that it opened again, or on an open one. */
export const INCIDENT_COUNTED = { New: 'new', Reopened: 'reopened', Repeated: 'repeated' } as const
export type IncidentCounted = (typeof INCIDENT_COUNTED)[keyof typeof INCIDENT_COUNTED]

/** An incident as the store keeps it, without the users and bots it hit. */
export interface StoredIncident {
  readonly id: string
  readonly source: IncidentSource
  readonly kind: string
  readonly place: string
  readonly fingerprint: string
  readonly status: IncidentStatus
  readonly severity: IncidentSeverity
  readonly severityByHand: boolean
  readonly count: number
  readonly firstAt: Date
  readonly lastAt: Date
  readonly closedAt: Date | null
  readonly sentryIssue: string | null
  readonly assigneeId: string | null
  /** The users it hit, each counted once, and the bots. */
  readonly users: number
  readonly bots: number
}

/** A failure counted on its incident: how, the severity it had before, and the incident after. */
export interface RecordedIncident {
  readonly counted: IncidentCounted
  /** None for a new incident. */
  readonly severityBefore: IncidentSeverity | null
  readonly incident: StoredIncident
}

/** The times that a failure is counted by: now, where the closed incidents that open again begin, and the hour of many users. */
export interface IncidentTimes {
  readonly now: Date
  readonly reopensAfter: Date
  readonly manyUsersSince: Date
}

/** What the admins' board asks of the incidents (task 18.4), the newest seen first. */
export interface IncidentQuery {
  readonly status?: IncidentStatus
  readonly severity?: IncidentSeverity
  readonly limit: number
}

/** The incidents' store (task 18.3). */
export interface IncidentStore {
  /**
   * Counts a failure on the open incident of its fingerprint, else on the closed one that ended after `reopensAfter`, opened again, else on a
   * new one, seen at `now` at the latest; the user and the bot it hit with it, when they are still there. The severity is then `severityOf` the facts. One fingerprint is
   * counted by one writer at a time, so two processes that see the same failure at once make one incident.
   */
  record(
    signal: IncidentSignal,
    fingerprint: string,
    times: IncidentTimes,
    severityOf: (facts: SeverityFacts, current: IncidentSeverity | null, byHand: boolean) => IncidentSeverity
  ): Promise<RecordedIncident>
  /** Closes the open incidents last seen before `before`, at `at`; the closed ones. */
  closeQuiet(before: Date, at: Date): Promise<StoredIncident[]>
  /** Deletes the closed incidents that ended before `before`, with their hits; how many. An open one is never deleted. */
  deleteClosed(before: Date): Promise<number>
  /** The clean-up as an admin set it; on, with the specification's days, while none did. */
  cleanup(): Promise<IncidentCleanup>
  setCleanup(cleanup: IncidentCleanup, adminId: string, at: Date): Promise<IncidentCleanup>
  list(query: IncidentQuery): Promise<StoredIncident[]>
  find(id: string): Promise<StoredIncident | null>
}

/** The token of `IncidentStore` among the providers. */
export const INCIDENT_STORE = Symbol('IncidentStore')
