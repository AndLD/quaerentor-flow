/** What the door counts of a source, for the page of the admins (28.5): each is a number of requests or of searches within a time. */
export const OUTSIDE_COUNTER = {
  /** Requests that the door sent or gave up on. */
  Requests: 'requests',
  /** Refusals of a site: a 429, a 503 that names a wait, or a page that stands for one; one for each try that met it. */
  Refused: 'refused',
  /** Tries that were made again after a first one failed. */
  TriedAgain: 'triedAgain',
  /** Requests that ended with no answer. */
  Failed: 'failed',
  /** Answers that were a feed with no items: a true answer, which a sudden run of may be a silent refusal. */
  Empty: 'empty',
  /** Searches that a run left out after all their tries. */
  LeftOut: 'leftOut',
  /** Requests that had no turn in the time they were given. */
  NoTurn: 'noTurn'
} as const
export type OutsideCounter = (typeof OUTSIDE_COUNTER)[keyof typeof OUTSIDE_COUNTER]

export type OutsideCountsOf = Readonly<Record<OutsideCounter, number>>

/** The port of the counts of the door that every process shares, by the hour, kept for a week. Counting never fails nor waits: a count that cannot be kept is lost. */
export interface OutsideCounts {
  add(source: string, counter: OutsideCounter, by?: number): void
  /** The sources that were counted since `sinceMs`, and what each was counted. */
  since(sinceMs: number): Promise<ReadonlyMap<string, OutsideCountsOf>>
}

export const NO_COUNTS: OutsideCountsOf = {
  requests: 0,
  refused: 0,
  triedAgain: 0,
  failed: 0,
  empty: 0,
  leftOut: 0,
  noTurn: 0
}

/** The hours that the counts are kept in. */
export const COUNT_HOUR_MS = 60 * 60 * 1000
/** How long the counts are kept: a week and a day. */
export const COUNTS_KEPT_DAYS = 8

/** The start of the hour that holds `at`. */
export const hourOf = (at: number): number => Math.floor(at / COUNT_HOUR_MS) * COUNT_HOUR_MS
