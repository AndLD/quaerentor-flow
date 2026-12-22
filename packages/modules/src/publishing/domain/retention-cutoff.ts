const DAY_MS = 24 * 60 * 60 * 1000

/** The moment before which a published post has outlived the retention period: `days` before `now`. */
export function retentionCutoff(now: Date, days: number): Date {
  return new Date(now.getTime() - days * DAY_MS)
}

/** How long the post of a preview or of a test run is kept: it reaches no channel, so the bot's retention period does not apply (I-128). */
export const UNPUBLISHED_POST_DAYS = 7
