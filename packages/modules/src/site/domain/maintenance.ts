/** The maintenance of the website: announced for a time or started, until an admin ends or cancels it. The store holds one. */
export interface Maintenance {
  /** When it starts; when it started, once that time has passed. */
  readonly startsAt: Date
  /** When it is expected to end, when an admin named a time; the maintenance ends when an admin ends it, not at this time. */
  readonly expectedEnd: Date | null
  /** Whether the users were told that it started. */
  readonly startTold: boolean
  /** When an admin set it: what tells it from another one set for the same time. */
  readonly setAt: Date
}
