import { INCIDENT_SEVERITY, type IncidentCleanup, type IncidentSeverity } from '@quaerentor/contracts'
import {
  type Clock,
  type IncidentSignal,
  type Notice,
  NOTIFICATION_KIND,
  type Notifier,
  TOLD_BY_OWN_KIND
} from '@quaerentor/kernel'
import {
  cleanedBefore,
  fingerprintOf,
  manyUsersSince,
  quietBefore,
  raisedSeverity,
  reopensAfter,
  severityByRules
} from './incident-rules.js'
import {
  INCIDENT_COUNTED,
  type IncidentQuery,
  type IncidentStore,
  type RecordedIncident,
  type StoredIncident,
  type StoredIncidentReach
} from './incident-store.js'

/** What a sweep did: the incidents it closed, which the alarm chat is told of as ended (task 18.5), and how many the clean-up deleted. */
export interface IncidentSweep {
  readonly closed: readonly StoredIncident[]
  readonly deleted: number
}

/** The name of the alarm of an incident that goes on: it begins when the incident does and ends when the sweep closes it. */
const alarmOf = (incident: Pick<StoredIncident, 'id'>): string => `incident:${incident.id}`

/** The admins' notice of an incident: what failed by its class and its place, how many users it hit and Sentry's event; never the text of an error. */
function noticeOf(incident: StoredIncident, alarmed = false): Notice {
  return {
    kind: NOTIFICATION_KIND.Incident,
    params: {
      incidentId: incident.id,
      source: incident.source,
      severity: incident.severity,
      kind: incident.kind,
      place: incident.place,
      users: incident.users,
      ...(incident.sentryIssue !== null && { sentry: incident.sentryIssue }),
      ...(alarmed && TOLD_BY_OWN_KIND)
    }
  }
}

/** The token of `Incidents` among the providers. */
export const INCIDENTS = Symbol('Incidents')

/**
 * The incidents' use cases (record 0010, task 18.3): a failure that a module told of counted on its incident with the severity of the rules, the
 * sweep that closes the quiet ones and cleans up the old, and what the admins' board (18.4) and the alarms (18.5) read.
 */
export class Incidents {
  constructor(
    private readonly store: IncidentStore,
    private readonly clock: Clock,
    private readonly notifier: Pick<Notifier, 'tellAdmins' | 'raise' | 'end'>
  ) {}

  /**
   * Counts one failure; the severity is raised by the rules when more are hit, and is left as it is once an admin set it. The admins of support
   * are told of a new incident and of one opened again, once each, never of a repeat, and the alarm chat with them by the kind of its severity (task 18.5).
   * An incident that rises to a higher severity is told once more, for that severity, and the chat hears when the sweep closes it. A failure that a
   * kind of the chat of its own tells of (`alarmed`) is not told in the chat as an incident too.
   */
  async record(signal: IncidentSignal): Promise<RecordedIncident> {
    const now = this.clock.now()
    const recorded = await this.store.record(
      signal,
      fingerprintOf(signal),
      { now, reopensAfter: reopensAfter(now), manyUsersSince: manyUsersSince(now) },
      (facts, current, byHand) => raisedSeverity(current ?? INCIDENT_SEVERITY.Low, severityByRules(facts), byHand)
    )
    const { counted, incident, severityBefore } = recorded
    const alarmed = signal.alarmed === true
    const notice = noticeOf(incident, alarmed)
    if (counted !== INCIDENT_COUNTED.Repeated) {
      // What a kind of the chat tells of already has no alarm of its own to end: the admins' bell is told of it as it always was, once for each count
      if (alarmed)
        await this.notifier.tellAdmins({
          ...notice,
          key: `${NOTIFICATION_KIND.Incident}:${incident.id}:${String(incident.count)}`
        })
      else await this.notifier.raise(alarmOf(incident), notice)
    } else if (severityBefore !== incident.severity) {
      await this.notifier.tellAdmins({
        ...notice,
        key: `${NOTIFICATION_KIND.Incident}:${incident.id}:${incident.severity}`
      })
    }
    return recorded
  }

  /** Closes the incidents quiet for their hours, then deletes the closed ones past the clean-up's days, unless the clean-up is off. */
  async sweep(): Promise<IncidentSweep> {
    const now = this.clock.now()
    const closed = await this.store.closeQuiet(quietBefore(now), now)
    // The chat hears the end of each, in the kind of the severity it closed with; the notifier fails nothing
    for (const incident of closed) await this.notifier.end(alarmOf(incident), noticeOf(incident))
    const cleanup = await this.store.cleanup()
    const deleted = cleanup.enabled ? await this.store.deleteClosed(cleanedBefore(now, cleanup.days)) : 0
    return { closed, deleted }
  }

  list(query: IncidentQuery): Promise<StoredIncident[]> {
    return this.store.list(query)
  }

  find(id: string): Promise<StoredIncident | null> {
    return this.store.find(id)
  }

  /** What the admins' board sets (task 18.4): the severity by hand; the rules leave it alone from then on. */
  setSeverity(id: string, severity: IncidentSeverity): Promise<StoredIncident | null> {
    return this.store.setSeverity(id, severity)
  }

  reach(id: string, limit: number): Promise<StoredIncidentReach[]> {
    return this.store.hitsOf(id, limit)
  }

  cleanup(): Promise<IncidentCleanup> {
    return this.store.cleanup()
  }

  /** What the admins' board sets (task 18.4): the days of the clean-up, or the clean-up switched off, with who set it. */
  setCleanup(cleanup: IncidentCleanup, adminId: string): Promise<IncidentCleanup> {
    return this.store.setCleanup(cleanup, adminId, this.clock.now())
  }
}
