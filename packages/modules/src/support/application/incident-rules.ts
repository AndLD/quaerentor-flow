import { createHash } from 'node:crypto'
import { INCIDENT_RULES, INCIDENT_SEVERITY, type IncidentSeverity } from '@quaerentor/contracts'
import type { IncidentSignal } from '@quaerentor/kernel'

// The fixed rules of an incident (record 0010, the specification's page on support): its fingerprint, its severity, when it closes, when it
// opens again and when the clean-up deletes it. Pure, with the time given, so that a test holds each rule with a clock of its own.

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS
const MINUTE_MS = 60 * 1000

/** The same failure, whoever it hit: the digest of the source, the kind and the place, which hold no id and no text of a user. */
export function fingerprintOf({ source, kind, place }: Pick<IncidentSignal, 'source' | 'kind' | 'place'>): string {
  return createHash('sha256').update(`${source}\n${kind}\n${place}`).digest('hex')
}

/**
 * The kinds of failures that mean the service is down, whatever their place: the database or the sign-in cannot be reached. Any of them is
 * critical at once.
 */
export const SERVICE_DOWN_KINDS: readonly string[] = ['PrismaClientInitializationError', 'IdentityUnavailable']

/** What the rules of the severity read of an incident once a failure is counted on it. */
export interface SeverityFacts {
  readonly kind: string
  /** The users it hit within the hour of the rule. */
  readonly usersWithinHour: number
  /** Whether the user it hit now has two bots or more, and every one that is not paused failed within the hour. */
  readonly everyBotOfAUser: boolean
  /** Whether it hit a bot. */
  readonly botHit: boolean
}

/** The severity of the rules: critical when the service is down or many users are hit, high when every bot of a user fails, medium for a bot. */
export function severityByRules({ kind, usersWithinHour, everyBotOfAUser, botHit }: SeverityFacts): IncidentSeverity {
  if (SERVICE_DOWN_KINDS.includes(kind) || usersWithinHour >= INCIDENT_RULES.manyUsers)
    return INCIDENT_SEVERITY.Critical
  if (everyBotOfAUser) return INCIDENT_SEVERITY.High
  return botHit ? INCIDENT_SEVERITY.Medium : INCIDENT_SEVERITY.Low
}

/** The severities from the lowest: an incident is raised along them and never lowered by the rules. */
const ORDER: readonly IncidentSeverity[] = [
  INCIDENT_SEVERITY.Low,
  INCIDENT_SEVERITY.Medium,
  INCIDENT_SEVERITY.High,
  INCIDENT_SEVERITY.Critical
]

/** The severity after a failure is counted: the higher of the one it has and the rules', unless an admin set it by hand. */
export function raisedSeverity(
  current: IncidentSeverity,
  byRules: IncidentSeverity,
  byHand: boolean
): IncidentSeverity {
  if (byHand) return current
  return ORDER.indexOf(byRules) > ORDER.indexOf(current) ? byRules : current
}

/** Where the hour of the rule of many users begins. */
export const manyUsersSince = (now: Date): Date =>
  new Date(now.getTime() - INCIDENT_RULES.manyUsersWithinMinutes * MINUTE_MS)

/** An open incident seen last before this is quiet, and closes. */
export const quietBefore = (now: Date): Date => new Date(now.getTime() - INCIDENT_RULES.quietHours * HOUR_MS)

/** A closed incident that ended after this opens again when its failure comes back; one that ended earlier leaves a new incident to it. */
export const reopensAfter = (now: Date): Date => new Date(now.getTime() - INCIDENT_RULES.reopenDays * DAY_MS)

/** A closed incident that ended before this is deleted by the clean-up of `days`. */
export const cleanedBefore = (now: Date, days: number): Date => new Date(now.getTime() - days * DAY_MS)
