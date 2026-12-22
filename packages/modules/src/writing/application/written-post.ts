import type { PostBlock } from '@quaerentor/kernel'
import type { PostMedia } from '../domain/post-template.js'

/** The post a run wrote for one destination, as the publishing stage sends it. */
export interface WrittenPost {
  readonly runId: string
  readonly destinationId: string
  readonly botId: string
  readonly blocks: readonly PostBlock[]
  readonly media?: PostMedia
  /** The text the model wrote for the footer's line, which the next posts of the destination must not repeat. */
  readonly generatedText?: string
  /** When the retention emptied the post of a preview or a test run (I-128): its blocks and media are gone. */
  readonly deletedAt?: Date
  readonly createdAt: Date
}

export interface WrittenPostRepository {
  /** Keeps a run's post for a destination; a stage tried again replaces it. */
  save(post: WrittenPost): Promise<void>
  /** Replaces every post of a run by these, at once. */
  replace(runId: string, posts: readonly WrittenPost[]): Promise<void>
  /** Sets the blocks of a run's post for a destination to what its user left (task 24.1); the media stay. */
  editBlocks(runId: string, destinationId: string, blocks: readonly PostBlock[]): Promise<void>
  ofRun(runId: string): Promise<WrittenPost[]>
  /** The texts of the footer's line in a destination's latest posts, newest first. */
  lastGeneratedTexts(botId: string, destinationId: string, count: number): Promise<string[]>
}
