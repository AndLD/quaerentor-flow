import type { Logger } from '@nestjs/common'
import type { ApprovalNotice } from '../application/sign-up-gate.js'
import type { User } from '../domain/user.js'

/** The approval told to the log only, by the user's id and never their email: the server's command has no queue, and the person sees it at their next sign-in. */
export class LoggedApprovalNotice implements ApprovalNotice {
  constructor(private readonly logger: Pick<Logger, 'log'>) {}

  approved({ id }: User): Promise<void> {
    this.logger.log(`An admin approved the waiting account ${id}; the server's command sends no email`)
    return Promise.resolve()
  }
}
