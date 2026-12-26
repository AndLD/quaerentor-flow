import {
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  Post,
  Put,
  UnprocessableEntityException
} from '@nestjs/common'
import {
  type AdminBotSources,
  type AdminOutlet,
  type AdminOutletList,
  type AdminOutletSearch,
  adminOutletSearchSchema,
  API_ERROR_CODE,
  AUDIT_ACTION,
  AUDIT_TARGET,
  type FeedSearchQueued,
  PERMISSION,
  type SetBotSource,
  setBotSourceSchema,
  type SetOutlet,
  type SetOutletFeed,
  setOutletFeedSchema,
  setOutletSchema
} from '@quaerentor/contracts'
import type { Result } from '@quaerentor/kernel'
import { z } from 'zod'
import { Audited, type AuditedCall, type AuditedTarget, Requires } from '../../access/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import {
  LIBRARY_ADMIN,
  LIBRARY_ADMIN_REFUSAL,
  type LibraryAdmin,
  type LibraryAdminRefusal
} from '../application/library-admin.js'

const uuid = z.uuid()

/** An id of the path, or 404 for one that cannot be an id. */
function idOf(value: string, what: string): string {
  if (!uuid.safeParse(value).success) throw new NotFoundException(`No such ${what}`)
  return value
}

/** The answer of a change, or the HTTP error of its refusal. */
function answerOf<Value>(result: Result<Value, LibraryAdminRefusal>): Value {
  if (result.ok) return result.value
  switch (result.error) {
    case LIBRARY_ADMIN_REFUSAL.BadAddress:
      throw new UnprocessableEntityException({
        code: API_ERROR_CODE.SourceAddress,
        message: 'A feed address must be an HTTPS URL of a site'
      })
    case LIBRARY_ADMIN_REFUSAL.FeedAnswers:
      throw new ConflictException('The feed of this outlet answers; there is nothing to search')
    case LIBRARY_ADMIN_REFUSAL.Conflict:
      throw new ConflictException(
        'The outlet or the bot was changed meanwhile, or its plan does not allow this; read it again'
      )
    case LIBRARY_ADMIN_REFUSAL.NotFound:
      throw new NotFoundException('No such outlet, bot or source')
  }
}

/** The host of a feed's address: what the log keeps of it, as the rest of an address may carry a key. */
function hostOf(address: string): string | null {
  return URL.parse(/^[a-z][a-z0-9+.-]*:\/\//i.test(address) ? address : `https://${address}`)?.host ?? null
}

const outletAudited = ({ params, body }: AuditedCall): AuditedTarget => ({
  type: AUDIT_TARGET.Outlet,
  id: params['outletId'] ?? null,
  change: body === undefined ? {} : (body as Record<string, unknown>)
})

/** The search in the admin area (task 13.6): each route names the permission it needs. */
@Controller('admin')
export class LibraryAdminController {
  constructor(@Inject(LIBRARY_ADMIN) private readonly admin: LibraryAdmin) {}

  @Get('bots/:botId/sources')
  @Requires(PERMISSION.BotsView, PERMISSION.LibraryManage)
  sources(@Param('botId') botId: string): Answer<AdminBotSources> {
    return this.admin.sourcesOf(idOf(botId, 'bot')).then(answerOf)
  }

  @Put('bots/:botId/sources/:sourceId')
  @Requires(PERMISSION.LibraryManage)
  @Audited(AUDIT_ACTION.BotSourceSwitch, ({ params, body }) => ({
    type: AUDIT_TARGET.Bot,
    id: params['botId'] ?? null,
    change: { source: params['sourceId'], ...(body as SetBotSource) }
  }))
  switchSource(
    @Param('botId') botId: string,
    @Param('sourceId') sourceId: string,
    @Body(new ZodValidationPipe(setBotSourceSchema)) { enabled }: SetBotSource
  ): Answer<AdminBotSources> {
    return this.admin.switchSource(idOf(botId, 'bot'), sourceId, enabled).then(answerOf)
  }

  /** By a body, so that a search is in no address and no log of one. */
  @Post('outlets/search')
  @HttpCode(200)
  @Requires(PERMISSION.LibraryManage, PERMISSION.OutletsManage)
  search(@Body(new ZodValidationPipe(adminOutletSearchSchema)) body: AdminOutletSearch): Answer<AdminOutletList> {
    return this.admin.outlets(body)
  }

  @Put('outlets/:outletId')
  @Requires(PERMISSION.OutletsManage)
  @Audited(AUDIT_ACTION.OutletSwitch, outletAudited)
  switchOutlet(
    @Param('outletId') outletId: string,
    @Body(new ZodValidationPipe(setOutletSchema)) { on }: SetOutlet
  ): Answer<AdminOutlet> {
    return this.admin.switchOutlet(idOf(outletId, 'outlet'), on).then(answerOf)
  }

  @Put('outlets/:outletId/feed')
  @Requires(PERMISSION.LibraryManage)
  @Audited(AUDIT_ACTION.OutletFeedSet, ({ params, body }) => ({
    type: AUDIT_TARGET.Outlet,
    id: params['outletId'] ?? null,
    change: { host: hostOf((body as SetOutletFeed).address) }
  }))
  chooseFeed(
    @Param('outletId') outletId: string,
    @Body(new ZodValidationPipe(setOutletFeedSchema)) { address }: SetOutletFeed
  ): Answer<AdminOutlet> {
    return this.admin.chooseFeed(idOf(outletId, 'outlet'), address).then(answerOf)
  }

  @Delete('outlets/:outletId/feed')
  @Requires(PERMISSION.LibraryManage)
  @Audited(AUDIT_ACTION.OutletFeedRemove, outletAudited)
  removeFeed(@Param('outletId') outletId: string): Answer<AdminOutlet> {
    return this.admin.removeFeed(idOf(outletId, 'outlet')).then(answerOf)
  }

  @Post('outlets/:outletId/feed/search')
  @HttpCode(200)
  @Requires(PERMISSION.LibraryManage)
  @Audited(AUDIT_ACTION.OutletFeedSearch, outletAudited)
  async searchFeed(@Param('outletId') outletId: string): Promise<FeedSearchQueued> {
    answerOf(await this.admin.searchFeed(idOf(outletId, 'outlet')))
    return { queued: true }
  }
}
