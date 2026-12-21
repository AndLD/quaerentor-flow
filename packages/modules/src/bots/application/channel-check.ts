/** Why a token does not serve a channel. */
export const CHANNEL_REFUSAL = {
  /** The network refused the token. */
  Token: 'refused',
  /** The network does not show the channel to the token's bot: a wrong address, or the bot is not in it. */
  NotFound: 'channel-not-found',
  /** The bot is in the channel but is not its administrator. */
  NotAdmin: 'channel-not-admin',
  NoPostRight: 'channel-no-post-right',
  /** Without it the retention cannot delete the posts. */
  NoDeleteRight: 'channel-no-delete-right',
  /** The address names a topic, and the chat is not a forum group. */
  NotForum: 'channel-not-forum',
  /** The network does not take anything for the topic: it is closed or gone, or the number is wrong. */
  TopicUnavailable: 'channel-topic-unavailable',
  /** The network does not answer now: nothing is known of the token or of the channel. */
  Unavailable: 'unavailable'
} as const
export type ChannelRefusal = (typeof CHANNEL_REFUSAL)[keyof typeof CHANNEL_REFUSAL]

/** Asks the network whether a bot's token can post to a channel and delete there, before the API keeps it (record 0008). */
export interface ChannelCheck {
  /** Nothing when the token serves the channel. It never throws: an error of a request could name the token. */
  refusalOf(token: string, channel: string): Promise<ChannelRefusal | null>
}
