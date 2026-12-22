import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common'
import { SERVICE_WATCH_TASK, serviceWatchQueue } from '@quaerentor/contracts'
import type { JobQueue } from '@quaerentor/kernel'
import { JOB_QUEUE } from '../../nest/index.js'
import { SERVICE_WATCH, type ServiceWatch } from '../application/service-watch.js'

/** The runner's look at the service's keys and bot, on its schedule. */
@Injectable()
export class ServiceWatchConsumer implements OnApplicationBootstrap {
  constructor(
    @Inject(JOB_QUEUE) private readonly queue: JobQueue,
    @Inject(SERVICE_WATCH) private readonly watch: ServiceWatch
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.watch.schedule()
    await this.queue.consume(serviceWatchQueue, ({ payload }) =>
      payload.task === SERVICE_WATCH_TASK.Digests ? this.watch.sweepDigests() : this.watch.look()
    )
  }
}
