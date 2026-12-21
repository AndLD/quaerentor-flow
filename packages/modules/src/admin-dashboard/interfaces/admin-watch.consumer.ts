import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common'
import { adminWatchQueue } from '@quaerentor/contracts'
import type { JobQueue } from '@quaerentor/kernel'
import { JOB_QUEUE } from '../../nest/index.js'
import { ADMIN_WATCH, type AdminWatch } from '../application/admin-watch.js'

/** The API's consumer of the look at the service: only the API reads what the dashboard shows. */
@Injectable()
export class AdminWatchConsumer implements OnApplicationBootstrap {
  constructor(
    @Inject(JOB_QUEUE) private readonly queue: JobQueue,
    @Inject(ADMIN_WATCH) private readonly watch: AdminWatch
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.consume(adminWatchQueue, () => this.watch.look())
  }
}
