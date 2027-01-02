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
  /** A kind of the alarm chat of its own already tells of this failure (the runs failing in a row): the chat is not told of it as an incident too. */
  readonly alarmed?: boolean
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

/** The reporter that reports nowhere: what a module takes where no composition gives it one, as in a test of another matter. */
export const NO_INCIDENTS: IncidentReporter = { report: () => undefined }

/**
 * What the user's own setup causes, which is no incident (the specification's page on support): the user is told of it, as they were before.
 * Each is decided by a kind of error that the code already has, where the failure is seen; this is the one list of them.
 */
export const OWN_FAULT = {
  /** The provider refused the user's or the bot's own key: the key's state was found `invalid` in the run. */
  KeyInvalid: 'key_invalid',
  /** The quota of the user's or the bot's own key is used up: the key's state was found `quota_used_up` in the run. */
  QuotaUsedUp: 'quota_used_up',
  /** The user has no key of a provider that the bot needs: `SearchFailed` or `WritingFailed` with no key. */
  NoKey: 'no_key',
  /** The channel refused the bot, its token or its rights, or put it out: `MessageNotSent` with its access lost, its token refused or it blocked. */
  ChannelRefused: 'channel_refused'
} as const

export type OwnFault = (typeof OWN_FAULT)[keyof typeof OWN_FAULT]

const OWN_FAULTS: readonly unknown[] = Object.values(OWN_FAULT)

/**
 * The user's own fault that an error names by its `fault` (`SearchFailed`, `WritingFailed`, `MessageNotSent`), or none: such a failure is no
 * incident and no error of the code, so it is reported neither to the board nor to Sentry.
 */
export function ownFaultOf(error: unknown): OwnFault | undefined {
  if (typeof error !== 'object' || error === null || !('fault' in error)) return undefined
  return OWN_FAULTS.includes(error.fault) ? (error.fault as OwnFault) : undefined
}

/** The kinds of the failures that mean the service is down, whatever their place: any of them is a critical incident at once (task 18.3). */
export const SERVICE_DOWN_KIND = {
  /** The database cannot be reached: the store's client could not connect, or lost its connection. */
  Database: 'DatabaseUnreachable',
  /** The sign-in's provider cannot be reached. */
  Identity: 'IdentityUnavailable'
} as const

/** The codes of the store's client and of the network for a database that cannot be reached. */
const DATABASE_UNREACHABLE_CODES: readonly string[] = [
  'P1001',
  'P1002',
  'P1017',
  'ECONNREFUSED',
  'ETIMEDOUT',
  'EHOSTUNREACH'
]

/**
 * What failed, as the kind of an incident: the class of the error, or `DatabaseUnreachable` for an error of the store's client that says the
 * database cannot be reached. Never the error's message, which may hold what a user wrote.
 */
export function failureKindOf(error: unknown): string {
  if (!(error instanceof Error)) return 'Error'
  const code = 'code' in error && typeof error.code === 'string' ? error.code : undefined
  if (
    error.name === 'PrismaClientInitializationError' ||
    (error.name.startsWith('PrismaClient') && code !== undefined && DATABASE_UNREACHABLE_CODES.includes(code))
  ) {
    return SERVICE_DOWN_KIND.Database
  }
  return error.name
}
