import type { SupportIncident } from '@quaerentor/contracts'
import type { StoredIncident, StoredIncidentReach } from './incident-store.js'

/** An incident as the admins' board has it, with the users and bots it hit (none in the list, where only their numbers are). */
export const supportIncidentOf = (
  incident: StoredIncident,
  reach: readonly StoredIncidentReach[]
): SupportIncident => ({
  id: incident.id,
  source: incident.source,
  kind: incident.kind,
  place: incident.place,
  status: incident.status,
  severity: incident.severity,
  severityByHand: incident.severityByHand,
  count: incident.count,
  firstAt: incident.firstAt.toISOString(),
  lastAt: incident.lastAt.toISOString(),
  closedAt: incident.closedAt?.toISOString() ?? null,
  sentryIssue: incident.sentryIssue,
  users: incident.users,
  bots: incident.bots,
  reach: reach.map(({ userId, email, name, bot, firstAt, lastAt }) => ({
    user: { id: userId, email, name },
    bot,
    firstAt: firstAt.toISOString(),
    lastAt: lastAt.toISOString()
  }))
})
