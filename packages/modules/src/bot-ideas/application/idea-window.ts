const DAY_MS = 24 * 60 * 60 * 1000

/** A request of a user as the window reads it: when it was made, and when the window it belongs to began, which a request of an earlier release has not. */
export interface WindowedIdea {
  readonly createdAt: Date
  readonly windowStart: Date | null
}

/** Where a user stands in their window of 24 hours (I-237). */
export interface IdeaWindow {
  /** The requests that count now. */
  readonly used: number
  /** When the window began, or null where none is open: none was made, or the last window has ended. */
  readonly startedAt: Date | null
  /** When the window ends and every request is back, or null where none is open. */
  readonly endsAt: Date | null
}

/**
 * The user's window at `at`: it begins with their first request and gives all of them back 24 hours later, and the next one begins with the next
 * request. A request counts when its window began after `at` less a day; one that names no window (made by the release before) is its own,
 * as under the rolling count it was.
 */
export function windowOf(ideas: readonly WindowedIdea[], at: Date): IdeaWindow {
  const earliest = at.getTime() - DAY_MS
  const open = ideas
    .map(({ createdAt, windowStart }) => (windowStart ?? createdAt).getTime())
    .filter((began) => began > earliest)
  if (open.length === 0) return { used: 0, startedAt: null, endsAt: null }
  const began = Math.min(...open)
  return { used: open.length, startedAt: new Date(began), endsAt: new Date(began + DAY_MS) }
}
