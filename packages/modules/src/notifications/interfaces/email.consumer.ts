import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common'
import { emailQueue } from '@quaerentor/contracts'
import type { JobQueue } from '@quaerentor/kernel'
import { JOB_QUEUE } from '../../nest/index.js'
import { NOTIFICATION_EMAILS, type NotificationEmails } from '../application/notification-emails.js'

/** The API's consumer of the emails to send: only it holds the sender. The queue tries a job again only when the sender says its failure passes (a `PassingFailure`), with the tries of `EMAIL_RETRY`; any other failure ends the job among the failed ones. */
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
