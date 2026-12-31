import { type BeforeApplicationShutdown, Inject, Injectable } from '@nestjs/common'
import type { JobQueue, Logger } from '@quaerentor/kernel'
import { JOB_QUEUE, LOGGER } from './tokens.js'

/**
 * Stops the queue's workers when the app closes (I-249): no new job is taken, the jobs at work are let end for a few seconds, and those still
 * at work go back to the queue, so that the next runner takes them up in seconds and the queue does not count the stop as a stall. It comes
 * before the rest of the shutdown, which the handlers of those jobs still use for the seconds they are given.
 */
@Injectable()
export class QueueAtShutdown implements BeforeApplicationShutdown {
  constructor(
    @Inject(JOB_QUEUE) private readonly queue: JobQueue,
    @Inject(LOGGER) private readonly log: Logger
  ) {}

  async beforeApplicationShutdown(): Promise<void> {
    const { givenBack, held } = await this.queue.stop()
    if (givenBack > 0 || held > 0) this.log.info({ givenBack, held }, 'the queue was stopped with jobs at work')
  }
}
