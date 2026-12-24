/** One part of a topic that a post shows in parts (the local topic: the cities and their councils, the systemic changes). */
export interface TopicPart {
  readonly id: string
  readonly name: string
}

/**
 * One group of the owner-edited topic list. The topics are data of the owner's file, not constants: `id` names the topic in the
 * store, `name` is what a post shows, with its `icon` and its `note` when the topic has them, and `parts` is empty unless the post shows the
 * topic in parts.
 */
export interface Topic {
  readonly id: string
  readonly name: string
  readonly icon?: string
  readonly note?: string
  /** The most items of the topic one post lists (the whole topic, when it is shown in parts); none when the topic has no limit of its own (I-189). */
  readonly itemLimit?: number
  readonly parts: readonly TopicPart[]
}
