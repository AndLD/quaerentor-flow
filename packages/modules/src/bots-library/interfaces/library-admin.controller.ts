import { Body, Controller, Delete, HttpCode, Inject, NotFoundException, Param, Post, Put } from '@nestjs/common'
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
import {
  Audited,
  AuditNote,
  type AuditedCall,
  type AuditedTarget,
  type AuditNoter,
  Requires
} from '../../access/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import {
  type Changed,
  LIBRARY_ADMIN,
  type LibraryAdmin,
  type LibraryAdminRefusal
} from '../application/library-admin.js'

const uuid = z.uuid()

/** An id of the path, or 404 for one that cannot be an id. */
function idOf(value: string, what: string): string {
  if (!uuid.safeParse(value).success) throw new NotFoundException(`No such ${what}`)
  return value
}

/** The answer of a change, or the 404 of its refusal; a repeat of an act, which changed nothing, is noted for the log. */
function answerOf<Value>(result: Result<Changed<Value>, LibraryAdminRefusal>, what: string, note: AuditNoter): Value {
  if (!result.ok) throw new NotFoundException(`No such ${what}`)
  if (!result.value.changed) note({ unchanged: true })
  return result.value.value
}

/** An act that changed nothing (a repeat) is in the log as such, with no reason or place that was never stored. */
const repeated = ({ note }: AuditedCall): boolean => note['unchanged'] === true

/**
 * What the log keeps of an act on a bot: which bot, and what is set now as the answer says it (never the text that was sent, which may not have
 * been stored), or that a repeat changed nothing.
 */
const botAudited =
  (set: (bot: AdminLibraryBot) => Readonly<Record<string, unknown>> = () => ({})) =>
  (call: AuditedCall): AuditedTarget => {
    const bot = call.answer as AdminLibraryBot
    return {
      type: AUDIT_TARGET.Bot,
      id: call.params['botId'] ?? null,
      change: { name: bot.name, ...(repeated(call) ? { unchanged: true } : set(bot)) }
    }
  }

const userAudited =
  (set: (right: PublishRight) => Readonly<Record<string, unknown>> = () => ({})) =>
  (call: AuditedCall): AuditedTarget => ({
    type: AUDIT_TARGET.User,
    id: call.params['userId'] ?? null,
    change: repeated(call) ? { unchanged: true } : set(call.answer as PublishRight)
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
  @Requires(PERMISSION.BotsLibraryView, PERMISSION.BotsLibraryManage)
  search(
    @Body(new ZodValidationPipe(adminBotsLibrarySearchSchema)) body: AdminBotsLibrarySearch
  ): Answer<AdminBotsLibraryList> {
    return this.library.search(body)
  }

  @Put('bots-library/:botId/block')
  @Requires(PERMISSION.BotsLibraryManage)
  @Audited(AUDIT_ACTION.BotsLibraryBlock, botAudited(({ blockedReason }) => ({ reason: blockedReason })))
  block(
    @Param('botId') botId: string,
    @Body(new ZodValidationPipe(libraryReasonSchema)) { reason }: LibraryReason,
    @AuditNote() note: AuditNoter
  ): Answer<AdminLibraryBot> {
    return this.library.block(idOf(botId, 'bot'), reason).then((result) => answerOf(result, 'bot', note))
  }

  @Delete('bots-library/:botId/block')
  @Requires(PERMISSION.BotsLibraryManage)
  @Audited(AUDIT_ACTION.BotsLibraryUnblock, botAudited())
  unblock(@Param('botId') botId: string, @AuditNote() note: AuditNoter): Answer<AdminLibraryBot> {
    return this.library.unblock(idOf(botId, 'bot')).then((result) => answerOf(result, 'bot', note))
  }

  @Put('bots-library/:botId/promotion')
  @Requires(PERMISSION.BotsLibraryManage)
  @Audited(AUDIT_ACTION.BotsLibraryPromote, botAudited(({ promotedOrder }) => ({ order: promotedOrder })))
  promote(
    @Param('botId') botId: string,
    @Body(new ZodValidationPipe(libraryPlaceSchema)) { order }: LibraryPlace,
    @AuditNote() note: AuditNoter
  ): Answer<AdminLibraryBot> {
    return this.library.promote(idOf(botId, 'bot'), order).then((result) => answerOf(result, 'bot', note))
  }

  @Delete('bots-library/:botId/promotion')
  @Requires(PERMISSION.BotsLibraryManage)
  @Audited(AUDIT_ACTION.BotsLibraryUnpromote, botAudited())
  unpromote(@Param('botId') botId: string, @AuditNote() note: AuditNoter): Answer<AdminLibraryBot> {
    return this.library.promote(idOf(botId, 'bot'), null).then((result) => answerOf(result, 'bot', note))
  }

  @Put('bots-library/:botId/landing')
  @Requires(PERMISSION.BotsLibraryManage)
  @Audited(AUDIT_ACTION.BotsLibraryLanding, botAudited(({ landingOrder }) => ({ order: landingOrder })))
  landing(
    @Param('botId') botId: string,
    @Body(new ZodValidationPipe(libraryPlaceSchema)) { order }: LibraryPlace,
    @AuditNote() note: AuditNoter
  ): Answer<AdminLibraryBot> {
    return this.library.markForLanding(idOf(botId, 'bot'), order).then((result) => answerOf(result, 'bot', note))
  }

  @Delete('bots-library/:botId/landing')
  @Requires(PERMISSION.BotsLibraryManage)
  @Audited(AUDIT_ACTION.BotsLibraryUnlanding, botAudited())
  unmark(@Param('botId') botId: string, @AuditNote() note: AuditNoter): Answer<AdminLibraryBot> {
    return this.library.markForLanding(idOf(botId, 'bot'), null).then((result) => answerOf(result, 'bot', note))
  }

  /** On the page of a user; it hides all the user's public bots at once, which the one rule of the library does with the right. */
  @Put('users/:userId/publish-right')
  @Requires(PERMISSION.BotsLibraryManage)
  @Audited(AUDIT_ACTION.PublishRightTake, userAudited(({ reason }) => ({ reason })))
  take(
    @Param('userId') userId: string,
    @Body(new ZodValidationPipe(libraryReasonSchema)) { reason }: LibraryReason,
    @AuditNote() note: AuditNoter
  ): Answer<PublishRight> {
    return this.library.takeRight(idOf(userId, 'user'), reason).then((result) => answerOf(result, 'user', note))
  }

  @Delete('users/:userId/publish-right')
  @Requires(PERMISSION.BotsLibraryManage)
  @Audited(AUDIT_ACTION.PublishRightGive, userAudited())
  give(@Param('userId') userId: string, @AuditNote() note: AuditNoter): Answer<PublishRight> {
    return this.library.giveRight(idOf(userId, 'user')).then((result) => answerOf(result, 'user', note))
  }
}
