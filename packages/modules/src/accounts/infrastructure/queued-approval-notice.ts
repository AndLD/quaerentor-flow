import { EMAIL_TEMPLATE, emailQueue, emailSendOptions } from '@quaerentor/contracts'
import type { JobQueue } from '@quaerentor/kernel'
import type { ApprovalNotice } from '../application/sign-up-gate.js'
import type { User } from '../domain/user.js'

/** The approval of a person of the waiting list, handed to the queue of the emails by the user's id: the API's sender writes it (task 15.5), with the tries of every email (I-228). */
export class QueuedApprovalNotice implements ApprovalNotice {
  constructor(private readonly queue: Pick<JobQueue, 'send'>) {}

  async approved({ id }: User): Promise<void> {
    await this.queue.send(
      emailQueue,
      { userId: id, template: EMAIL_TEMPLATE.Approval, params: {} },
      emailSendOptions(`email-approval-${id}`)
    )
  }
}
