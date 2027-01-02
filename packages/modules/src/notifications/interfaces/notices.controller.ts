import { Body, Controller, Get, HttpCode, Inject, Post } from '@nestjs/common'
import {
  AUDIT_ACTION,
  AUDIT_TARGET,
  type NoticeAudience,
  type NoticeSent,
  PERMISSION,
  type SendNotice,
  sendNoticeSchema
} from '@quaerentor/contracts'
import { Audited, AuditNote, type AuditNoter, Requires } from '../../access/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { NOTICES, type Notices } from '../application/notices.js'

/** The notice to every user, for the admins who hold `notices.send` (the routes `getNoticeAudience` and `sendNotice`). */
@Controller('admin/notices')
export class NoticesController {
  constructor(@Inject(NOTICES) private readonly notices: Notices) {}

  @Get('audience')
  @Requires(PERMISSION.NoticesSend)
  audience(): Answer<NoticeAudience> {
    return this.notices.reach().then((users) => ({ users }))
  }

  @Post()
  @HttpCode(200)
  @Requires(PERMISSION.NoticesSend)
  // The notice's id names the object; the log keeps its words as the service took them, and how many were told
  @Audited(AUDIT_ACTION.NoticeSend, ({ answer, note }) => ({
    type: AUDIT_TARGET.Notice,
    id: typeof note['id'] === 'string' ? note['id'] : null,
    change: {
      ...Object.fromEntries(Object.entries(note).filter(([name]) => name !== 'id')),
      users: (answer as NoticeSent).users
    }
  }))
  send(
    @Body(new ZodValidationPipe(sendNoticeSchema)) { id, alsoByEmail, ...texts }: SendNotice,
    @AuditNote() note: AuditNoter
  ): Answer<NoticeSent> {
    // The box is a line of the log with the words: whether the notice went by email as well is what an admin answers for
    note({ id, ...texts, ...(alsoByEmail !== undefined && { alsoByEmail }) })
    return this.notices.send(id, texts, alsoByEmail).then((users) => ({ users }))
  }
}
