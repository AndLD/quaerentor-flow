import { Body, Controller, HttpCode, Inject, Post } from '@nestjs/common'
import { type EmailLogList, type EmailLogSearch, emailLogSearchSchema, PERMISSION } from '@quaerentor/contracts'
import { Requires } from '../../access/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { EMAIL_LOG, type EmailLog } from '../application/email-log.js'

/** The log of the emails the service sent, for the admins who hold `emails.view` (the route `searchEmailLog`): read only. */
@Controller('admin/emails')
export class EmailLogController {
  constructor(@Inject(EMAIL_LOG) private readonly log: EmailLog) {}

  @Post('search')
  @HttpCode(200)
  @Requires(PERMISSION.EmailsView)
  search(@Body(new ZodValidationPipe(emailLogSearchSchema)) { status, after }: EmailLogSearch): Answer<EmailLogList> {
    return this.log.search(status, after && { at: new Date(after.at), id: after.id }).then(({ entries, next }) => ({
      entries: [...entries],
      next: next && { at: next.at.toISOString(), id: next.id }
    }))
  }
}
