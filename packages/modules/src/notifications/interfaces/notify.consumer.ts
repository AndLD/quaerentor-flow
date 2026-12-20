import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common'
import { type Notification, notifyQueue } from '@quaerentor/contracts'
import type { JobQueue } from '@quaerentor/kernel'
import { JOB_QUEUE } from '../../nest/index.js'
import { NotificationsGateway } from './notifications.gateway.js'

/** What the consumer asks of the gateway. */
interface OpenPages {
  push(userId: string, notification: Notification): Promise<void>
}

/** The API's consumer of the pushes: a notification made in any process reaches the open pages through the gateway. */
@Injectable()
export class NotifyConsumer implements OnApplicationBootstrap {
  constructor(
    @Inject(JOB_QUEUE) private readonly queue: JobQueue,
    @Inject(NotificationsGateway) private readonly gateway: OpenPages
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.consume(notifyQueue, ({ payload }) => this.gateway.push(payload.userId, payload.notification))
  }
}
