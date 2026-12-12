/** Where an item sits in the bot's topics: exactly one topic, and one of its parts when the topic has parts. */
export interface TopicPlacement {
  readonly topicId: string
  readonly partId?: string
}
