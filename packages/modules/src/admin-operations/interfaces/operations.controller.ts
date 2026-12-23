import { Body, Controller, Get, HttpCode, Inject, NotFoundException, Param, Post, Put } from '@nestjs/common'
import {
  type AdminQueues,
  type AdminRunners,
  AUDIT_ACTION,
  AUDIT_TARGET,
  type FailedJobsAction,
  failedJobsActionSchema,
  type Permission,
  PERMISSION,
  type RunnerBots,
  type RunnerBotsRequest,
  runnerBotsRequestSchema,
  type RunnerGroupChange,
  runnerGroupChangeSchema
} from '@quaerentor/contracts'
import { RUNNER_GROUP_NAME } from '@quaerentor/kernel'
import { z } from 'zod'
import { Audited, type AuditedCall, type AuditedTarget, HeldPermissions, Requires } from '../../access/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { FAILED_JOBS, type FailedJobs } from '../application/failed-jobs.js'
import { RUNNER_GROUPS, type RunnerGroups } from '../application/runner-groups.js'

const uuid = z.uuid()

/** The count of a call that took all the failed jobs of a queue: 404 for no such queue. */
const counted = (count: number | null): { count: number } => {
  if (count === null) throw new NotFoundException('No such queue')
  return { count }
}

/** What the log keeps of all the failed jobs of a queue tried again or dropped: the queue and how many; nothing when there were none. */
const allAudited = ({ body, answer }: AuditedCall): AuditedTarget => {
  const { count } = answer as { count: number }
  return count === 0
    ? null
    : { type: AUDIT_TARGET.Job, id: null, change: { queue: (body as FailedJobsAction).queue, count } }
}

/** The queues of the service and its runner groups in the admin area (task 13.12): each route names the permission it needs. */
@Controller('admin')
export class OperationsController {
  constructor(
    @Inject(FAILED_JOBS) private readonly failed: FailedJobs,
    @Inject(RUNNER_GROUPS) private readonly runners: RunnerGroups
  ) {}

  @Get('queues')
  @Requires(PERMISSION.QueuesManage)
  queues(): Answer<AdminQueues> {
    return this.failed.read()
  }

  @Post('queues/retry-all')
  @HttpCode(200)
  @Requires(PERMISSION.QueuesManage)
  @Audited(AUDIT_ACTION.QueueRetryAll, allAudited)
  retryAll(@Body(new ZodValidationPipe(failedJobsActionSchema)) body: FailedJobsAction): Answer<{ count: number }> {
    return this.failed.retryAll(body.queue).then(counted)
  }

  @Post('queues/drop-all')
  @HttpCode(200)
  @Requires(PERMISSION.QueuesManage)
  @Audited(AUDIT_ACTION.QueueDropAll, allAudited)
  dropAll(@Body(new ZodValidationPipe(failedJobsActionSchema)) body: FailedJobsAction): Answer<{ count: number }> {
    return this.failed.dropAll(body.queue).then(counted)
  }

  @Get('runners')
  @Requires(PERMISSION.RunnersManage)
  groups(): Answer<AdminRunners> {
    return this.runners.read()
  }

  /** By a body, so that the owners' emails are in no address and no log of one. */
  @Post('runners/:group/bots/search')
  @HttpCode(200)
  @Requires(PERMISSION.RunnersManage)
  bots(
    @Param('group') group: string,
    @Body(new ZodValidationPipe(runnerBotsRequestSchema)) body: RunnerBotsRequest,
    @HeldPermissions() held: readonly Permission[] = []
  ): Answer<RunnerBots> {
    if (!RUNNER_GROUP_NAME.test(group)) throw new NotFoundException('No such runner group')
    return this.runners.botsOf(group, body, held.includes(PERMISSION.UsersView))
  }

  @Put('runners/bots/:botId')
  @Requires(PERMISSION.RunnersManage)
  @Audited(AUDIT_ACTION.BotRunnerGroup, ({ params, answer }) => {
    const { group, before } = answer as { group: string; before: string }
    return before === group ? null : { type: AUDIT_TARGET.Bot, id: params['botId'] ?? null, change: { group, before } }
  })
  async change(
    @Param('botId') botId: string,
    @Body(new ZodValidationPipe(runnerGroupChangeSchema)) body: RunnerGroupChange
  ): Promise<{ group: string; before: string }> {
    const moved = uuid.safeParse(botId).success ? await this.runners.move(botId, body.group) : null
    if (moved === null) throw new NotFoundException('No such bot')
    return moved
  }
}
