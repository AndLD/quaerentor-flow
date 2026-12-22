import type { PostBlock } from '@quaerentor/kernel'
import type { FixedItemFailure } from '../domain/fixed-item.js'
import type { FixedItemRecords } from './fixed-items/fixed-item-records.js'
import type { WrittenPost, WrittenPostRepository } from './written-post.js'

/** The token of `Writings` among the providers. */
export const WRITINGS = Symbol('Writings')

/** The facade of the writing module for the publishing stage: the posts a run wrote, one for each destination. */
export class Writings {
  constructor(
    private readonly posts: WrittenPostRepository,
    private readonly fixedRecords: Pick<FixedItemRecords, 'ofRun'>
  ) {}

  /** The fixed items left out of a run's post, each with why. */
  async leftOutOf(runId: string): Promise<FixedItemFailure[]> {
    const outcomes = await this.fixedRecords.ofRun(runId)
    return [...outcomes.values()].flatMap((outcome) => ('failed' in outcome ? [outcome.failed] : []))
  }

  postsOf(runId: string): Promise<WrittenPost[]> {
    return this.posts.ofRun(runId)
  }

  /** Sets the blocks of a run's posts to what their user left of them before publishing (task 24.1); the same edits set them the same way again. */
  async editPosts(
    runId: string,
    edits: readonly { readonly destinationId: string; readonly blocks: readonly PostBlock[] }[]
  ): Promise<void> {
    for (const { destinationId, blocks } of edits) await this.posts.editBlocks(runId, destinationId, blocks)
  }
}
