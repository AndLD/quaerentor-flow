import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common'
import { notifyQueue } from '@quaerentor/contracts'
import type { JobQueue } from '@quaerentor/kernel'
import { JOB_QUEUE } from '../../nest/index.js'
import { NotificationsGateway } from './notifications.gateway.js'

/** The API's consumer of the pushes: a notification made in any process reaches the open pages through the gateway. */
@Injectable()
export class NotifyConsumer implements OnApplicationBootstrap {
  constructor(
    @Inject(JOB_QUEUE) private readonly queue: JobQueue,
    @Inject(NotificationsGateway) private readonly gateway: Pick<NotificationsGateway, 'push'>
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.consume(notifyQueue, ({ payload }) => this.gateway.push(payload.userId, payload.notification))
  }
}
