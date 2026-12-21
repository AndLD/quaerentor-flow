import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common'
import { botIdeaQueue } from '@quaerentor/contracts'
import type { JobQueue } from '@quaerentor/kernel'
import { JOB_QUEUE } from '../../nest/index.js'
import { MAKE_BOT_IDEA, type MakeBotIdea } from '../application/make-bot-idea.js'

/** The runner's consumer of the sentences that bots are set up from, which every runner takes. */
@Injectable()
export class BotIdeasConsumer implements OnApplicationBootstrap {
  constructor(
    @Inject(JOB_QUEUE) private readonly queue: JobQueue,
    @Inject(MAKE_BOT_IDEA) private readonly maker: MakeBotIdea
  ) {}

  onApplicationBootstrap(): Promise<void> {
    return this.queue.consume(botIdeaQueue, ({ payload }) => this.maker.handle(payload.ideaId))
  }
}
