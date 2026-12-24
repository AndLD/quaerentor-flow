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
    change: { uk: note['uk'], en: note['en'], ru: note['ru'], users: (answer as NoticeSent).users }
  }))
  send(
    @Body(new ZodValidationPipe(sendNoticeSchema)) { id, uk, en, ru }: SendNotice,
    @AuditNote() note: AuditNoter
  ): Answer<NoticeSent> {
    note({ id, uk, en, ru })
    return this.notices.send(id, { uk, en, ru }).then((users) => ({ users }))
  }
}
