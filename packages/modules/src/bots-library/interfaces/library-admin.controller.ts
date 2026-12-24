import {
  Body,
  Controller,
  Delete,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  Post,
  Put
} from '@nestjs/common'
import {
  type AdminBotsLibraryList,
  type AdminBotsLibrarySearch,
  adminBotsLibrarySearchSchema,
  type AdminLibraryBot,
  AUDIT_ACTION,
  AUDIT_TARGET,
  type LibraryPlace,
  libraryPlaceSchema,
  type LibraryReason,
  libraryReasonSchema,
  PERMISSION,
  type PublishRight
} from '@quaerentor/contracts'
import type { Result } from '@quaerentor/kernel'
import { z } from 'zod'
import { Audited, type AuditedCall, type AuditedTarget, Requires } from '../../access/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { LIBRARY_ADMIN, type LibraryAdmin, type LibraryAdminRefusal } from '../application/library-admin.js'

const uuid = z.uuid()

/** An id of the path, or 404 for one that cannot be an id. */
function idOf(value: string, what: string): string {
  if (!uuid.safeParse(value).success) throw new NotFoundException(`No such ${what}`)
  return value
}

/** The answer of a change, or the 404 of its refusal. */
function answerOf<Value>(result: Result<Value, LibraryAdminRefusal>, what: string): Value {
  if (result.ok) return result.value
  throw new NotFoundException(`No such ${what}`)
}

/** What the log keeps of a change of a bot: which bot, and what was set. */
const botAudited =
  (change: (call: AuditedCall) => Readonly<Record<string, unknown>> = () => ({})) =>
  (call: AuditedCall): AuditedTarget => ({
    type: AUDIT_TARGET.Bot,
    id: call.params['botId'] ?? null,
    change: { name: (call.answer as AdminLibraryBot).name, ...change(call) }
  })

const userAudited = ({ params, body }: AuditedCall): AuditedTarget => ({
  type: AUDIT_TARGET.User,
  id: params['userId'] ?? null,
  change: typeof (body as Partial<LibraryReason> | undefined)?.reason === 'string' ? { reason: (body as LibraryReason).reason } : {}
})

/**
 * The bots library in the admin area (task 25.7), which is not the library of sources (13.13): the bots that users published with their counts, the
 * block of a bot, its place among the promoted and on the landing page, and a user's right to publish. Each route names the permission it needs, and
 * every change is in the audit log.
 */
@Controller('admin')
export class LibraryAdminController {
  constructor(@Inject(LIBRARY_ADMIN) private readonly library: LibraryAdmin) {}

  /** By a body, so that a search by an email is in no address and no log of one. */
  @Post('bots-library/search')
  @HttpCode(200)
  @Requires(PERMISSION.BotsLibraryView)
  search(
    @Body(new ZodValidationPipe(adminBotsLibrarySearchSchema)) body: AdminBotsLibrarySearch
  ): Answer<AdminBotsLibraryList> {
    return this.library.search(body)
  }

  @Put('bots-library/:botId/block')
  @Requires(PERMISSION.BotsLibraryManage)
  @Audited(AUDIT_ACTION.BotsLibraryBlock, botAudited(({ body }) => ({ reason: (body as LibraryReason).reason })))
  block(
    @Param('botId') botId: string,
    @Body(new ZodValidationPipe(libraryReasonSchema)) { reason }: LibraryReason
  ): Answer<AdminLibraryBot> {
    return this.library.block(idOf(botId, 'bot'), reason).then((result) => answerOf(result, 'bot'))
  }

  @Delete('bots-library/:botId/block')
  @Requires(PERMISSION.BotsLibraryManage)
  @Audited(AUDIT_ACTION.BotsLibraryUnblock, botAudited())
  unblock(@Param('botId') botId: string): Answer<AdminLibraryBot> {
    return this.library.unblock(idOf(botId, 'bot')).then((result) => answerOf(result, 'bot'))
  }

  @Put('bots-library/:botId/promotion')
  @Requires(PERMISSION.BotsLibraryManage)
  @Audited(AUDIT_ACTION.BotsLibraryPromote, botAudited(({ body }) => ({ order: (body as LibraryPlace).order })))
  promote(
    @Param('botId') botId: string,
    @Body(new ZodValidationPipe(libraryPlaceSchema)) { order }: LibraryPlace
  ): Answer<AdminLibraryBot> {
    return this.library.promote(idOf(botId, 'bot'), order).then((result) => answerOf(result, 'bot'))
  }

  @Delete('bots-library/:botId/promotion')
  @Requires(PERMISSION.BotsLibraryManage)
  @Audited(AUDIT_ACTION.BotsLibraryUnpromote, botAudited())
  unpromote(@Param('botId') botId: string): Answer<AdminLibraryBot> {
    return this.library.promote(idOf(botId, 'bot'), null).then((result) => answerOf(result, 'bot'))
  }

  @Put('bots-library/:botId/landing')
  @Requires(PERMISSION.BotsLibraryManage)
  @Audited(AUDIT_ACTION.BotsLibraryLanding, botAudited(({ body }) => ({ order: (body as LibraryPlace).order })))
  landing(
    @Param('botId') botId: string,
    @Body(new ZodValidationPipe(libraryPlaceSchema)) { order }: LibraryPlace
  ): Answer<AdminLibraryBot> {
    return this.library.markForLanding(idOf(botId, 'bot'), order).then((result) => answerOf(result, 'bot'))
  }

  @Delete('bots-library/:botId/landing')
  @Requires(PERMISSION.BotsLibraryManage)
  @Audited(AUDIT_ACTION.BotsLibraryUnlanding, botAudited())
  unmark(@Param('botId') botId: string): Answer<AdminLibraryBot> {
    return this.library.markForLanding(idOf(botId, 'bot'), null).then((result) => answerOf(result, 'bot'))
  }

  /** On the page of a user; it hides all the user's public bots at once, which the one rule of the library does with the right. */
  @Put('users/:userId/publish-right')
  @Requires(PERMISSION.BotsLibraryManage)
  @Audited(AUDIT_ACTION.PublishRightTake, userAudited)
  take(
    @Param('userId') userId: string,
    @Body(new ZodValidationPipe(libraryReasonSchema)) { reason }: LibraryReason
  ): Answer<PublishRight> {
    return this.library.takeRight(idOf(userId, 'user'), reason).then((result) => answerOf(result, 'user'))
  }

  @Delete('users/:userId/publish-right')
  @Requires(PERMISSION.BotsLibraryManage)
  @Audited(AUDIT_ACTION.PublishRightGive, userAudited)
  give(@Param('userId') userId: string): Answer<PublishRight> {
    return this.library.giveRight(idOf(userId, 'user')).then((result) => answerOf(result, 'user'))
  }
}
