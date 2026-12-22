import type { PostRewriter, Rewritten } from '../../../src/writing/index.js'

/** A rewriter that keeps the posts as they are, unless a test names another outcome; `current` is the bot's version of now. */
export class FakeRewriter implements PostRewriter {
  /** Whether each rewrite was asked to fill the fixed items anew. */
  readonly asked: boolean[] = []
  outcome: Rewritten | undefined

  constructor(private readonly current: () => Promise<number>) {}

  async rewrite(_run: unknown, refill: boolean): Promise<Rewritten> {
    this.asked.push(refill)
    return this.outcome ?? { version: await this.current(), rejected: [] }
  }
}
