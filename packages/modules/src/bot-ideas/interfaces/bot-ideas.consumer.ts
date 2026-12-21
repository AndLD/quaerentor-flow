import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common'
import { BOT_IDEA_TASK, botIdeaQueue } from '@quaerentor/contracts'
import type { Clock, JobQueue } from '@quaerentor/kernel'
import { CLOCK, JOB_QUEUE } from '../../nest/index.js'
import type { BotIdeaRepository } from '../application/bot-idea-repository.js'
import { MAKE_BOT_IDEA, type MakeBotIdea } from '../application/make-bot-idea.js'

/** The token of the store of the ideas, among the providers of the runner. */
export const BOT_IDEA_STORE = Symbol('BotIdeaStore')

/** Once an hour, past the half of it, so that it does not fall on the runs' own hour. */
const PRUNE_SCHEDULE = { cron: '37 * * * *', timeZone: 'UTC' } as const

/** The runner's consumer of the sentences that bots are set up from, which every runner takes, and of the hourly deletion of the old ones. */
@Injectable()
export class BotIdeasConsumer implements OnApplicationBootstrap {
  constructor(
    @Inject(JOB_QUEUE) private readonly queue: Pick<JobQueue, 'consume' | 'schedule'>,
    @Inject(MAKE_BOT_IDEA) private readonly maker: MakeBotIdea,
    @Inject(BOT_IDEA_STORE) private readonly ideas: Pick<BotIdeaRepository, 'prune'>,
    @Inject(CLOCK) private readonly clock: Pick<Clock, 'now'>
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.consume(botIdeaQueue, ({ payload }) =>
      'ideaId' in payload ? this.maker.handle(payload.ideaId) : this.ideas.prune(this.clock.now())
    )
    await this.queue.schedule(botIdeaQueue, BOT_IDEA_TASK.Prune, PRUNE_SCHEDULE, { task: BOT_IDEA_TASK.Prune })
  }
}
