/** A copy of a public bot as the store keeps it. */
export interface StoredCopy {
  readonly copyBotId: string
  readonly sourceBotId: string
  readonly userId: string
  readonly createdAt: Date
}

/** What the copy of a public bot (task 25.6) keeps and reads beside the bots: who a bot belongs to, and the record of a copy. */
export interface CopyStore {
  /** The user a bot that is not deleted belongs to; nothing for a bot that is gone. */
  ownerOf(botId: string): Promise<string | null>
  /** Records a copy; one already recorded for the copy bot is left as it is, so that a second press adds nothing. */
  record(copy: StoredCopy): Promise<void>
}
