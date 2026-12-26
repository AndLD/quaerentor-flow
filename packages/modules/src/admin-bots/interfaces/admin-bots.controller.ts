import {
  Body,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Inject,
  NotFoundException,
  Param,
  Post,
  Put
} from '@nestjs/common'
import {
  adminBotSearchSchema,
  API_ERROR_CODE,
  AUDIT_ACTION,
  AUDIT_TARGET,
  type ClearRunAnswer,
  type ClearRunRequest,
  clearRunRequestSchema,
  type AdminBot,
  type AdminBotDetail,
  type AdminBotList,
  type AdminBotSearch,
  type AdminBotVersionDetail,
  type AdminBotVersionPage,
  type BotVersionSearch,
  botVersionSearchSchema,
  PERMISSION,
  type Run,
  type RunDetail,
  type RunList
} from '@quaerentor/contracts'
import { z } from 'zod'
import {
  Audited,
  type AuditedCall,
  type AuditedTarget,
  AuditRefusal,
  type AuditRefuser,
  Requires
} from '../../access/index.js'
import { CurrentUser, type User } from '../../accounts/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { runAnswerOf } from '../../runs/index.js'
import { REFUSALS_KEPT_AS_SKIPPED, RUN_FAILURE, type RunFailure } from '../../runs/index.js'
import { ADMIN_BOT_HISTORY, type AdminBotHistory } from '../application/admin-bot-history.js'
import { BOT_ADMIN, type BotAdmin } from '../application/bot-admin.js'
import { CLEARING_REFUSAL } from '../application/run-clearing.js'

const uuid = z.uuid()

const WHOLE_NUMBER = /^[1-9]\d{0,9}$/

/** An id of the path, or 404 for one that cannot be an id. */
function idOf(value: string, what: string): string {
  if (!uuid.safeParse(value).success) throw new NotFoundException(`No such ${what}`)
  return value
}

/** The HTTP error of a run that did not start, with the code the pages tell the admin by. */
function refusal(failure: RunFailure): Error {
  switch (failure) {
    case RUN_FAILURE.Limit:
      return new HttpException(
        { code: API_ERROR_CODE.RunLimit, message: "The owner's runs of the last 24 hours are used up" },
        HttpStatus.TOO_MANY_REQUESTS
      )
    case RUN_FAILURE.Running:
      return new ConflictException({ code: API_ERROR_CODE.RunInProgress, message: 'The bot is running a run already' })
    case RUN_FAILURE.Previewing:
      return new ConflictException({
        code: API_ERROR_CODE.PreviewInProgress,
        message: 'A preview of the bot is being written'
      })
    case RUN_FAILURE.Blocked:
      return new ConflictException({
        code: API_ERROR_CODE.BotOwnerBlocked,
        message: "The bot's user is blocked: none of their bots runs"
      })
    case RUN_FAILURE.Deleting:
      return new ConflictException({
        code: API_ERROR_CODE.BotOwnerDeleting,
        message: "The bot's account is being deleted: none of its bots runs"
      })
    case RUN_FAILURE.ChannelOff:
      return new ConflictException({
        code: API_ERROR_CODE.ChannelOff,
        message: 'The channel is off: switch it on to test it'
      })
    case RUN_FAILURE.NoLiveChannel:
      return new ConflictException({
        code: API_ERROR_CODE.NoLiveChannel,
        message: "None of the bot's channels is live: a run would work for nobody"
      })
    default:
      return new NotFoundException('No such bot')
  }
}

const botAudited = ({ params, answer }: AuditedCall): AuditedTarget => ({
  type: AUDIT_TARGET.Bot,
  id: params['botId'] ?? null,
  change: { name: (answer as AdminBot).name }
})

/** Every bot, its runs and the actions on them in the admin area (task 13.4): each route names the permission it needs. */
@Controller('admin/bots')
export class AdminBotsController {
  constructor(
    @Inject(BOT_ADMIN) private readonly bots: BotAdmin,
    @Inject(ADMIN_BOT_HISTORY) private readonly history: AdminBotHistory
  ) {}

  /** By a body, so that a search by an email is in no address and no log of one. */
  @Post('search')
  @HttpCode(200)
  @Requires(PERMISSION.BotsView)
  search(@Body(new ZodValidationPipe(adminBotSearchSchema)) body: AdminBotSearch): Answer<AdminBotList> {
    return this.bots.search(body)
  }

  @Get(':botId')
  @Requires(PERMISSION.BotsView)
  read(@Param('botId') botId: string): Answer<AdminBotDetail> {
    return this.bots.detail(idOf(botId, 'bot')).then((detail) => {
      if (detail === null) throw new NotFoundException('No such bot')
      return detail
    })
  }

  /** The versions of a bot's settings, as its user has them and with the admin who made each that an admin made (I-205); the permission that shows the bot. */
  @Post(':botId/versions/search')
  @HttpCode(200)
  @Requires(PERMISSION.BotsView)
  versions(
    @Param('botId') botId: string,
    @Body(new ZodValidationPipe(botVersionSearchSchema)) { after }: BotVersionSearch
  ): Answer<AdminBotVersionPage> {
    return this.history.page(idOf(botId, 'bot'), after).then((page) => {
      if (page === null) throw new NotFoundException('No such bot')
      return page
    })
  }

  @Get(':botId/versions/:version')
  @Requires(PERMISSION.BotsView)
  version(@Param('botId') botId: string, @Param('version') version: string): Answer<AdminBotVersionDetail> {
    const number = WHOLE_NUMBER.test(version) ? Number(version) : 0
    return this.history.detail(idOf(botId, 'bot'), number).then((detail) => {
      if (detail === null) throw new NotFoundException('No such version')
      return detail
    })
  }

  @Put(':botId/pause')
  @Requires(PERMISSION.BotsManage)
  @Audited(AUDIT_ACTION.BotPause, botAudited)
  pause(@Param('botId') botId: string): Answer<AdminBot> {
    return this.bots.pause(idOf(botId, 'bot')).then(changed)
  }

  @Put(':botId/resume')
  @Requires(PERMISSION.BotsManage)
  @Audited(AUDIT_ACTION.BotResume, botAudited)
  resume(@Param('botId') botId: string): Answer<AdminBot> {
    return this.bots.resume(idOf(botId, 'bot')).then(changed)
  }

  @Post(':botId/runs')
  @Requires(PERMISSION.BotsManage)
  @Audited(AUDIT_ACTION.BotRun, ({ params, answer }) => ({
    type: AUDIT_TARGET.Bot,
    id: params['botId'] ?? null,
    change: { runId: (answer as Run).id }
  }))
  run(@Param('botId') botId: string, @AuditRefusal() refused: AuditRefuser): Answer<Run> {
    return this.bots.run(idOf(botId, 'bot')).then((result) => {
      if (!result.ok) {
        const { failure, skippedRunId } = result.error
        // The skipped run's id is what ties the entry to the run it left (I-132), not the time of the two
        if (REFUSALS_KEPT_AS_SKIPPED.has(failure))
          refused({
            type: AUDIT_TARGET.Bot,
            id: botId,
            change: { refused: failure, ...(skippedRunId !== undefined && { runId: skippedRunId }) }
          })
        throw refusal(failure)
      }
      return runAnswerOf(result.value)
    })
  }

  @Get(':botId/runs')
  @Requires(PERMISSION.RunsView)
  runs(@Param('botId') botId: string): Answer<RunList> {
    return this.bots.runsOf(idOf(botId, 'bot')).then((runs) => {
      if (runs === null) throw new NotFoundException('No such bot')
      return { runs: runs.map(runAnswerOf) }
    })
  }

  @Post(':botId/runs/:runId/clear')
  @HttpCode(200)
  @Requires(PERMISSION.RunsManage)
  // Only a confirmation that matches what was shown queues the clearing: the others only say what would go, and change nothing
  @Audited(AUDIT_ACTION.RunClear, ({ params, answer }) =>
    (answer as ClearRunAnswer).outcome === 'queued'
      ? { type: AUDIT_TARGET.Run, id: params['runId'] ?? null, change: { botId: params['botId'] } }
      : null
  )
  clear(
    @CurrentUser() admin: User,
    @Param('botId') botId: string,
    @Param('runId') runId: string,
    @Body(new ZodValidationPipe(clearRunRequestSchema)) body: ClearRunRequest
  ): Answer<ClearRunAnswer> {
    return this.bots.clear(admin.id, idOf(botId, 'bot'), idOf(runId, 'run'), body.confirm === true).then((result) => {
      if ('answer' in result) return result.answer
      if (result.refused === CLEARING_REFUSAL.Running)
        throw new ConflictException({
          code: API_ERROR_CODE.RunInProgress,
          message: 'The bot is running a run: a run is cleared when none works'
        })
      throw new NotFoundException('No such run')
    })
  }

  @Get(':botId/runs/:runId')
  @Requires(PERMISSION.RunsView)
  report(@Param('botId') botId: string, @Param('runId') runId: string): Answer<RunDetail> {
    return this.bots.report(idOf(botId, 'bot'), idOf(runId, 'run')).then((report) => {
      if (report === null) throw new NotFoundException('No such run')
      const { run, topics, kept, posts, problems } = report
      return { run: runAnswerOf(run), topics, kept, posts, problems }
    })
  }
}

function changed(bot: AdminBot | null): AdminBot {
  if (bot === null) throw new NotFoundException('No such bot')
  return bot
}
