const DAY_MS = 24 * 60 * 60 * 1000

/** The moment before which a published post has outlived the retention period: `days` before `now`. */
export function retentionCutoff(now: Date, days: number): Date {
  return new Date(now.getTime() - days * DAY_MS)
}
