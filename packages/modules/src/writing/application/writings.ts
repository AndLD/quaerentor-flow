import type { WrittenPost, WrittenPostRepository } from './written-post.js'

/** The token of `Writings` among the providers. */
export const WRITINGS = Symbol('Writings')

/** The facade of the writing module for the publishing stage: the posts a run wrote, one for each destination. */
export class Writings {
  constructor(private readonly posts: WrittenPostRepository) {}

  postsOf(runId: string): Promise<WrittenPost[]> {
    return this.posts.ofRun(runId)
  }
}
