import type { Logger } from '@nestjs/common'
import type { ApprovalNotice } from '../application/sign-up-gate.js'
import type { User } from '../domain/user.js'

/** The approval told to the log only, by the user's id and never their email, until the service sends its own emails (task 15.5). */
export class LoggedApprovalNotice implements ApprovalNotice {
  constructor(private readonly logger: Pick<Logger, 'log'>) {}

  approved({ id }: User): Promise<void> {
    this.logger.log(`An admin approved the waiting account ${id}; its email waits for the service's emails (task 15.5)`)
    return Promise.resolve()
  }
}
