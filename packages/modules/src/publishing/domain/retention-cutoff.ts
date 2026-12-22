const DAY_MS = 24 * 60 * 60 * 1000

/** The moment before which a published post has outlived the retention period: `days` before `now`. */
export function retentionCutoff(now: Date, days: number): Date {
  return new Date(now.getTime() - days * DAY_MS)
}

/**
 * How long the written post of a preview, of a test run and of a channel test is kept: a preview and a test run reach no channel, so the
 * bot's retention period does not apply (I-128); the message of a channel test is taken from its channel by that period, but its post is kept
 * no longer than the preview's (I-151).
 */
export const UNPUBLISHED_POST_DAYS = 7
