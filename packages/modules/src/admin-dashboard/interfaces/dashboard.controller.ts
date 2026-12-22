import { Body, Controller, Get, HttpCode, Inject, NotFoundException, Param, Post } from '@nestjs/common'
import {
  type AdminDashboard,
  AUDIT_ACTION,
  AUDIT_TARGET,
  type DeadLetterAction,
  deadLetterActionSchema,
  type Permission,
  PERMISSION,
  USAGE_SPAN,
  type UsageSeries,
  type UsageSpan
} from '@quaerentor/contracts'
import { Audited, type AuditedCall, type AuditedTarget, HeldPermissions, Requires } from '../../access/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { DASHBOARD, type Dashboard } from '../application/dashboard.js'
import { USAGE_HISTORY, type UsageHistory } from '../application/usage-history.js'

const handled = (found: boolean): { done: true } => {
  if (!found) throw new NotFoundException('No such job')
  return { done: true }
}

const jobAudited = ({ body }: AuditedCall): AuditedTarget => {
  const { id, queue } = body as DeadLetterAction
  return { type: AUDIT_TARGET.Job, id, change: { queue } }
}

/** The dashboard without the users of the reported refusals, for an admin who may not see the users. */
const unnamed = (dashboard: AdminDashboard): AdminDashboard => ({
  ...dashboard,
  topicRefusals: {
    ...dashboard.topicRefusals,
    reports: dashboard.topicRefusals.reports.map((report) => ({ ...report, userId: null }))
  }
})

const isSpan = (span: string): span is UsageSpan => (Object.values(USAGE_SPAN) as string[]).includes(span)

/** The dashboard of the admin area and the actions on its dead letters (task 13.7): each route names the permission it needs. */
@Controller('admin')
export class DashboardController {
  constructor(
    @Inject(DASHBOARD) private readonly dashboard: Dashboard,
    @Inject(USAGE_HISTORY) private readonly history: UsageHistory
  ) {}

  @Get('dashboard')
  @Requires(PERMISSION.DashboardView)
  read(@HeldPermissions() held: readonly Permission[] = []): Answer<AdminDashboard> {
    return this.dashboard
      .read()
      .then((dashboard) => (held.includes(PERMISSION.UsersView) ? dashboard : unnamed(dashboard)))
  }

  /** The use of resources over a span: from the samples in the queue's server, so the page asks it every 10 seconds without the database. */
  @Get('dashboard/usage/:span')
  @Requires(PERMISSION.DashboardView)
  usage(@Param('span') span: string): Answer<UsageSeries> {
    if (!isSpan(span)) throw new NotFoundException('No such span')
    return this.history.read(span)
  }

  @Post('queues/retry-job')
  @HttpCode(200)
  @Requires(PERMISSION.QueuesManage)
  @Audited(AUDIT_ACTION.QueueRetryJob, jobAudited)
  retry(@Body(new ZodValidationPipe(deadLetterActionSchema)) body: DeadLetterAction): Answer<{ done: true }> {
    return this.dashboard.retry(body.queue, body.id).then(handled)
  }

  @Post('queues/drop-job')
  @HttpCode(200)
  @Requires(PERMISSION.QueuesManage)
  @Audited(AUDIT_ACTION.QueueDropJob, jobAudited)
  drop(@Body(new ZodValidationPipe(deadLetterActionSchema)) body: DeadLetterAction): Answer<{ done: true }> {
    return this.dashboard.drop(body.queue, body.id).then(handled)
  }
}
