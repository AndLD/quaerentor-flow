/** The token of the `SnapshotFollower` among the providers. */
export const SNAPSHOT_FOLLOWER = Symbol('SnapshotFollower')

/**
 * What the code that makes an automatic version of a bot, the runs that find a site or the clearing of a run that took one away, asks of the bots library
 * after it (I-203): to let the bot's public snapshot follow, if its user allows it and no change by hand waits. It never fails the caller's work.
 */
export interface SnapshotFollower {
  follow(botId: string): Promise<void>
}
