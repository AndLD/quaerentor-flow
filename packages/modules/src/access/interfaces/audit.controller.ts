import { Body, Controller, HttpCode, Inject, Post } from '@nestjs/common'
import { type AuditList, type AuditSearch, auditSearchSchema, PERMISSION } from '@quaerentor/contracts'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { AUDIT_LOG, type AuditLog } from '../application/audit-log.js'
import { Requires } from './permitted.guard.js'

/** The audit log of the admins' actions (task 13.8): read only, by a filter. */
@Controller('admin/audit')
export class AuditController {
  constructor(@Inject(AUDIT_LOG) private readonly log: AuditLog) {}

  /** By a body, so that a search by an email is in no address and no log of one. */
  @Post('search')
  @HttpCode(200)
  @Requires(PERMISSION.AuditView)
  search(@Body(new ZodValidationPipe(auditSearchSchema)) { after, ...filter }: AuditSearch): Answer<AuditList> {
    return this.log
      .search({ ...filter, ...(after && { after: { at: new Date(after.at), id: after.id } }) })
      .then((page) => ({
        entries: page.entries.map((entry) => ({
          ...entry,
          at: entry.at.toISOString(),
          change: { ...entry.change }
        })),
        next: page.next === null ? null : { at: page.next.at.toISOString(), id: page.next.id }
      }))
  }
}
