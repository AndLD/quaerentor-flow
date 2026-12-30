import { Body, Controller, Get, Inject, NotFoundException, Param, Put } from '@nestjs/common'
import {
  AUDIT_ACTION,
  AUDIT_TARGET,
  type DefaultsChanged,
  type NewBotSearch,
  newBotSearchSchema,
  PERMISSION,
  type PlanLimits,
  planLimitsSchema,
  scheduleSchema,
  type ServiceDefaults
} from '@quaerentor/contracts'
import { Audited, type AuditedCall, type AuditedTarget, Requires } from '../../access/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { DEFAULTS_OF_ADMIN, type DefaultsOfAdmin } from '../application/defaults-admin.js'

const CHANGED: DefaultsChanged = { changed: true }

const scheduleAudited = ({ body }: AuditedCall): AuditedTarget => ({
  type: AUDIT_TARGET.Defaults,
  id: 'schedule',
  change: { ...(body as object) }
})

const searchAudited = ({ body }: AuditedCall): AuditedTarget => ({
  type: AUDIT_TARGET.Defaults,
  id: 'new-bot-search',
  change: { ...(body as NewBotSearch) }
})

const planAudited = ({ params, body }: AuditedCall): AuditedTarget => ({
  type: AUDIT_TARGET.Defaults,
  id: `plan:${params['planId'] ?? ''}`,
  change: { ...(body as PlanLimits) }
})

/** The defaults of the service in the admin area (task 13.14): every route is for `defaults.manage`, and each change is in the audit log. */
@Controller('admin/defaults')
export class DefaultsController {
  constructor(@Inject(DEFAULTS_OF_ADMIN) private readonly defaults: DefaultsOfAdmin) {}

  @Get()
  @Requires(PERMISSION.DefaultsManage)
  read(): Answer<ServiceDefaults> {
    return this.defaults.read()
  }

  @Put('schedule')
  @Requires(PERMISSION.DefaultsManage)
  @Audited(AUDIT_ACTION.DefaultsSchedule, scheduleAudited)
  changeSchedule(@Body(new ZodValidationPipe(scheduleSchema)) schedule: { times: string[] }): Answer<DefaultsChanged> {
    return this.defaults.changeSchedule(schedule).then(() => CHANGED)
  }

  @Put('new-bot-search')
  @Requires(PERMISSION.DefaultsManage)
  @Audited(AUDIT_ACTION.DefaultsNewBotSearch, searchAudited)
  changeNewBotSearch(@Body(new ZodValidationPipe(newBotSearchSchema)) search: NewBotSearch): Answer<DefaultsChanged> {
    return this.defaults.changeNewBotSearch(search).then(() => CHANGED)
  }

  @Put('plans/:planId')
  @Requires(PERMISSION.DefaultsManage)
  @Audited(AUDIT_ACTION.DefaultsPlanLimits, planAudited)
  changePlanLimits(
    @Param('planId') planId: string,
    @Body(new ZodValidationPipe(planLimitsSchema)) limits: PlanLimits
  ): Answer<DefaultsChanged> {
    return this.defaults.changePlanLimits(planId, limits).then((found) => {
      if (!found) throw new NotFoundException('No such plan')
      return CHANGED
    })
  }
}
