const DAY_MS = 24 * 60 * 60 * 1000

/** When the data of an account is erased, a deletion asked at `requestedAt` being kept `days` days. */
export const eraseAtOf = (requestedAt: Date, days: number): Date => new Date(requestedAt.getTime() + days * DAY_MS)

/** The date a file of the export is named by: the day it was made, in UTC. */
export const exportDayOf = (at: Date): string => at.toISOString().slice(0, 10)
