/** Asks the network whether a bot's token works (Telegram's `getMe`), before the API keeps it (record 0008). */
export interface TokenCheck {
  /** False when the network refuses the token; throws when the network does not answer. */
  isAccepted(token: string): Promise<boolean>
}
