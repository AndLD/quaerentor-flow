import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common'
import { emailQueue } from '@quaerentor/contracts'
import type { JobQueue } from '@quaerentor/kernel'
import { JOB_QUEUE } from '../../nest/index.js'
import { NOTIFICATION_EMAILS, type NotificationEmails } from '../application/notification-emails.js'

/** The API's consumer of the emails to send: only it holds the sender, and the queue tries again what the sender refused. */
@Injectable()
export class EmailConsumer implements OnApplicationBootstrap {
  constructor(
    @Inject(JOB_QUEUE) private readonly queue: JobQueue,
    @Inject(NOTIFICATION_EMAILS) private readonly emails: NotificationEmails
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.consume(emailQueue, ({ payload }) => this.emails.send(payload))
  }
}
