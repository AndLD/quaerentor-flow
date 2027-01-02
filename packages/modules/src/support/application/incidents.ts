import { INCIDENT_SEVERITY, type IncidentCleanup } from '@quaerentor/contracts'
import type { Clock, IncidentSignal } from '@quaerentor/kernel'
import {
  cleanedBefore,
  fingerprintOf,
  manyUsersSince,
  quietBefore,
  raisedSeverity,
  reopensAfter,
  severityByRules
} from './incident-rules.js'
import type { IncidentQuery, IncidentStore, RecordedIncident, StoredIncident } from './incident-store.js'

/** What a sweep did: the incidents it closed, which the alarms tell of as ended (task 18.5), and how many the clean-up deleted. */
export interface IncidentSweep {
  readonly closed: readonly StoredIncident[]
  readonly deleted: number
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
    private readonly clock: Clock
  ) {}

  /** Counts one failure; the severity is raised by the rules when more are hit, and is left as it is once an admin set it. */
  record(signal: IncidentSignal): Promise<RecordedIncident> {
    const now = this.clock.now()
    return this.store.record(
      signal,
      fingerprintOf(signal),
      { now, reopensAfter: reopensAfter(now), manyUsersSince: manyUsersSince(now) },
      (facts, current, byHand) => raisedSeverity(current ?? INCIDENT_SEVERITY.Low, severityByRules(facts), byHand)
    )
  }

  /** Closes the incidents quiet for their hours, then deletes the closed ones past the clean-up's days, unless the clean-up is off. */
  async sweep(): Promise<IncidentSweep> {
    const now = this.clock.now()
    const closed = await this.store.closeQuiet(quietBefore(now), now)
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

  cleanup(): Promise<IncidentCleanup> {
    return this.store.cleanup()
  }

  /** What the admins' board sets (task 18.4): the days of the clean-up, or the clean-up switched off, with who set it. */
  setCleanup(cleanup: IncidentCleanup, adminId: string): Promise<IncidentCleanup> {
    return this.store.setCleanup(cleanup, adminId, this.clock.now())
  }
}
