import type { BotConfiguration } from '@quaerentor/contracts'
import type { PostRewriter, Rewritten } from '../../../src/writing/index.js'

/** A rewriter that keeps the posts as they are, unless a test names another outcome; `current` is the bot's configuration of now. */
export class FakeRewriter implements PostRewriter {
  readonly asked: string[] = []
  outcome: Rewritten | undefined

  constructor(private readonly current: () => Promise<BotConfiguration>) {}

  async rewrite({ id }: { readonly id: string }): Promise<Rewritten> {
    this.asked.push(id)
    return this.outcome ?? { configuration: await this.current(), rejected: [] }
  }

  configurationFor(): Promise<BotConfiguration> {
    return this.current()
  }
}
