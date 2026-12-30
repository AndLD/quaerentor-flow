/** An hour in milliseconds: the longer window of the limits on a number of requests (the minute's is `MINUTE_MS`). */
export const HOUR_MS = 60 * 60 * 1000
/** A ticket that was not asked for in this time has been left by a process that stopped: it leaves the line of its source. */
export const TICKET_STALE_MS = 10_000
/** How soon a ticket that is not first in the line asks again, and one that waits for a place among the requests on their way. */
export const BEHIND_POLL_MS = 100
export const BUSY_POLL_MS = 50

/** What a source's limit holds back by a number: each part may be off (`null`). The pause between two requests is drawn by the caller. */
export interface TurnLimit {
  /** The most requests in a minute, and in an hour. */
  readonly perMinute: number | null
  readonly perHour: number | null
  /** The most requests that are on their way at once. */
  readonly atOnce: number | null
}

/** A request that waits for its turn at a source, or holds one. The line of a source is kept for each key, so a key whose limit is used up never holds back another's. */
export interface TurnTicket {
  readonly source: string
  /** The id of the key the source is asked with, never the key: its requests are counted apart. Empty for a source with no key. */
  readonly key: string
  readonly ticket: string
}

/** One ask for a turn. A ticket asks again and again until it is granted, and keeps its place in the line of its source meanwhile. */
export interface TurnAsk extends TurnTicket {
  /** The public addresses that may fetch the request, in the order of the choice: the first whose limit lets it go takes it. */
  readonly addresses: readonly string[]
  readonly limit: TurnLimit
  /** The pause that the ask draws for the one it grants: the next request of the same source and address waits for it. */
  readonly pauseMs: number
  /** The longest pause that the limit allows now: a pause that an earlier request set and that is longer is cut to it, so lowering a limit works from the next ask. */
  readonly pauseCapMs: number
  readonly now: number
  /** How long a request that is granted may hold its place among those on their way at once, if it never says it is done. */
  readonly holdMs: number
}

export type TurnAnswer =
  { readonly granted: true; readonly address: string } | { readonly granted: false; readonly retryInMs: number }

/**
 * The port of the turns of the requests that read from outside (record 0015), kept where every process shares them: a line for each source, in
 * the order asked, and for each source, public address and key the time of the last request, the requests of the last minute and hour and
 * those on their way. One ask is one step that two processes cannot do at once. The adapters are the queue's server and the process's memory.
 */
export interface Turns {
  /** Grants the ticket's turn if it is first in its source's line and a limit lets it go, else says when to ask again. */
  take(ask: TurnAsk): Promise<TurnAnswer>
  /** The request that was granted a turn at `address` is done: it no longer counts among those on their way. */
  release(ticket: TurnTicket, address: string): Promise<void>
  /** The ticket gives up its place in the line. */
  leave(ticket: TurnTicket): Promise<void>
  /**
   * A site refused a request at `address` (28.2): no request of the source goes out by it, for any bot, before `untilMs`. A pause that lasts longer
   * stands, so a late refusal never shortens one; the limit's own pause does not cap it.
   */
  pause(ticket: Pick<TurnTicket, 'source' | 'key'>, address: string, untilMs: number): Promise<void>
  /** Until when a refusal pauses the source at `address`, as seen at `now`: 0 when it is not paused. */
  pausedUntil(ticket: Pick<TurnTicket, 'source' | 'key'>, address: string, now: number): Promise<number>
}
