import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common'
import { botInvitationEmailQueue } from '@quaerentor/contracts'
import type { JobQueue } from '@quaerentor/kernel'
import { JOB_QUEUE } from '../../nest/index.js'
import { INVITATION_MAILS, type InvitationMails } from '../application/invitation-mails.js'

/** The API's consumer of the jobs that tell and email the person an invitation is for; the tries are those of `EMAIL_RETRY`, set where the job is sent. */
@Injectable()
export class InvitationMailsConsumer implements OnApplicationBootstrap {
  constructor(
    @Inject(JOB_QUEUE) private readonly queue: JobQueue,
    @Inject(INVITATION_MAILS) private readonly mails: InvitationMails
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.consume(botInvitationEmailQueue, ({ payload }) => this.mails.send(payload))
  }
}
