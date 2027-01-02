import { CLOSED_REPORT_STATUSES, REPORT_RULES, type ReportStatus } from '@quaerentor/contracts'

const DAY_MS = 86_400_000

/** Whether a status is one that an admin closed a report with. */
export const isClosedReport = (status: ReportStatus): boolean => CLOSED_REPORT_STATUSES.includes(status)

/** The moment before which a closing no longer lets the report be opened again: a report closed at or after it may be. */
export const reopenableSince = (now: Date): Date => new Date(now.getTime() - REPORT_RULES.reopenDays * DAY_MS)

/** Until when a report closed at `closedAt` may be opened again by one more message of its user, or nothing once the days are gone or while it is open. */
export function reopenableUntil(closedAt: Date | null, now: Date): Date | null {
  if (closedAt === null) return null
  const until = new Date(closedAt.getTime() + REPORT_RULES.reopenDays * DAY_MS)
  return until > now ? until : null
}
