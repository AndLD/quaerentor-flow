// The words of an incident that every module shares (record 0010, task 18.1): what a module tells the module `support` of a failure, and the port
// through which it tells it. Constants and types only, so that the contracts and the web app may take them.

/**
 * Where a failure was seen (the specification's page on support, "An incident"): an error of the server or a failed request, a failed run, a
 * failed stage of a run, a failed job of a queue (a dead letter), a bot whose runs find nothing 3 times in a row, and a bot whose items fall below
 * 30% of their 7-day average.
 */
export const INCIDENT_SOURCE = {
  Request: 'request',
  Run: 'run',
  Stage: 'stage',
  Job: 'job',
  EmptyRuns: 'empty_runs',
  ItemsDrop: 'items_drop'
} as const

export type IncidentSource = (typeof INCIDENT_SOURCE)[keyof typeof INCIDENT_SOURCE]

/**
 * One failure as its module saw it. `source`, `kind` and `place` make the fingerprint, so they never hold an id of a request, of a run or of a
 * person, nor a text that a user wrote: `kind` is what failed (the class of an error, a code), `place` is where (the pattern of a route, a stage,
 * the name of a queue). The user and the bot are the ones it hit, when it hit one; what the user's own setup causes is never sent.
 */
export interface IncidentSignal {
  readonly source: IncidentSource
  readonly kind: string
  readonly place: string
  readonly userId?: string
  readonly botId?: string
  /** Sentry's issue of the same error (task 18.7), when Sentry has one. */
  readonly sentryIssue?: string
  /** When it was seen. */
  readonly at: Date
}

/**
 * How a module tells of a failure (record 0010): it waits for nothing and never throws, so a failure to record an incident fails nothing else.
 * The module `support` gives the one implementation (task 18.3); a module takes it by the port and knows nothing of the incidents' tables.
 */
export interface IncidentReporter {
  report(signal: IncidentSignal): void
}
