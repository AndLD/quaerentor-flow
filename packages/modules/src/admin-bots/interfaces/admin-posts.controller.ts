import { Body, Controller, Get, HttpCode, Inject, NotFoundException, Param, Post } from '@nestjs/common'
import {
  type AdminPostList,
  type AdminPostSearch,
  adminPostSearchSchema,
  type AdminPostStatistics,
  AUDIT_ACTION,
  AUDIT_TARGET,
  PERMISSION
} from '@quaerentor/contracts'
import { z } from 'zod'
import { CurrentUser, type User } from '../../accounts/index.js'
import { Audited, type AuditedCall, type AuditedTarget, Requires } from '../../access/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { ADMIN_POSTS, type AdminPosts } from '../application/admin-posts.js'

const uuid = z.uuid()

/** An id of the path, or 404 for one that cannot be an id. */
function idOf(value: string): string {
  if (!uuid.safeParse(value).success) throw new NotFoundException('No such run')
  return value
}

const queued = (found: boolean): { queued: true } => {
  if (!found) throw new NotFoundException('No such run')
  return { queued: true }
}

const runAudited = ({ params }: AuditedCall): AuditedTarget => ({
  type: AUDIT_TARGET.Run,
  id: params['runId'] ?? null,
  change: { botId: params['botId'] }
})

/** The posts of every bot in the admin area (task 13.5): each route names the permission it needs. */
@Controller('admin')
export class AdminPostsController {
  constructor(@Inject(ADMIN_POSTS) private readonly posts: AdminPosts) {}

  /** By a body, so that a search by an email is in no address and no log of one. */
  @Post('posts/search')
  @HttpCode(200)
  @Requires(PERMISSION.PostsView)
  search(@Body(new ZodValidationPipe(adminPostSearchSchema)) body: AdminPostSearch): Answer<AdminPostList> {
    return this.posts.search(body)
  }

  @Get('posts/statistics')
  @Requires(PERMISSION.PostsView)
  statistics(): Answer<AdminPostStatistics> {
    return this.posts.statistics()
  }

  @Post('bots/:botId/runs/:runId/take-down')
  @HttpCode(200)
  @Requires(PERMISSION.PostsTakedown)
  @Audited(AUDIT_ACTION.PostTakeDown, runAudited)
  takeDown(
    @CurrentUser() admin: User,
    @Param('botId') botId: string,
    @Param('runId') runId: string
  ): Answer<{ queued: true }> {
    return this.posts.takeDown(admin.id, idOf(botId), idOf(runId)).then(queued)
  }

  @Post('bots/:botId/runs/:runId/resend')
  @HttpCode(200)
  @Requires(PERMISSION.PostsResend)
  @Audited(AUDIT_ACTION.PostResend, runAudited)
  resend(
    @CurrentUser() admin: User,
    @Param('botId') botId: string,
    @Param('runId') runId: string
  ): Answer<{ queued: true }> {
    return this.posts.resend(admin.id, idOf(botId), idOf(runId)).then(queued)
  }
}
