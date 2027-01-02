const DAY_MS = 86_400_000

/** The moment before which a closing no longer lets the report be opened again, `reopenDays` back from `now`: a report closed at or after it may be. */
export const reopenableSince = (now: Date, reopenDays: number): Date => new Date(now.getTime() - reopenDays * DAY_MS)

/** Until when a report closed at `closedAt` may be opened again by one more message of its user, or nothing once the days are gone or while it is open. */
export function reopenableUntil(closedAt: Date | null, now: Date, reopenDays: number): Date | null {
  if (closedAt === null) return null
  const until = new Date(closedAt.getTime() + reopenDays * DAY_MS)
  return until > now ? until : null
}
