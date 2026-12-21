/** A bot that deletes its posts after a time, as its user set it. */
export interface KeptBot {
  readonly botId: string
  readonly userId: string
  /** The period the bot's newest configuration names, in days. */
  readonly days: number
}

/** The retention period in force for a bot's posts, in days. */
export interface BotRetention {
  readonly botId: string
  readonly days: number
}
