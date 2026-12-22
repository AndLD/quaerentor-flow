/** A channel that a bot publishes to with a token of its own. */
export interface ChannelHolder {
  readonly userId: string
  readonly botId: string
  readonly botName: string
  readonly destinationId: string
  /** The destination's address as its configuration writes it */
  readonly channel: string
}

/** Which bots publish to a channel, of every user: what a connecting of a channel (21.10) refuses or warns about. */
export interface ChannelHolders {
  /** The destinations with a token, of bots not deleted, whose chat is one of `chats` (an `@username` or a `-100…` id). */
  holding(chats: readonly string[]): Promise<ChannelHolder[]>
}
