import { BOT_NEED, BotHolder, BotNeeds, type BotHolding } from '../../bot-access/index.js'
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
  UseGuards
} from '@nestjs/common'
import {
  API_ERROR_CODE,
  type Run,
  type RunList,
  type TestPostReaders,
  trySettingsChoiceSchema,
  type TrySettingsChoice
} from '@quaerentor/contracts'
import { REVIEW_STATE } from '@quaerentor/kernel'
import { SignedIn } from '../../accounts/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { BOTS, type Bots } from '../../bots/index.js'
import { RUNS, type Runs } from '../application/runs.js'
import { TEST_POST_AUDIENCE, type TestPostAudience } from '../application/test-post-audience.js'
import { RUN_FAILURE, type RunFailure, type StoredRun } from '../application/stored-run.js'

/** A run as the API answers it. */
export function runAnswerOf(run: StoredRun): Run {
  const {
    id,
    botId,
    trigger,
    byAdmin,
    wider,
    delivered,
    state,
    botVersion,
    skipReason,
    timeWindow,
    stages,
    review,
    createdAt,
    updatedAt
  } = run
  return {
    id,
    botId,
    trigger,
    ...(byAdmin && { byAdmin }),
    ...(wider && { wider }),
    ...(delivered && { delivered }),
    state,
    botVersion,
    // A number below 0 is the settings that the run took from the draft, kept as it ran with them (task 21.15)
    ...(botVersion < 0 && { draft: true as const }),
    ...(skipReason && { skipReason }),
    ...(timeWindow && { timeWindow: { from: timeWindow.from.toISOString(), to: timeWindow.to.toISOString() } }),
    stages,
    ...(review && {
      review: {
        state: review.state,
        waitHours: review.waitHours,
        atEnd: review.atEnd,
        freeItems: review.freeItems,
        itemsFreed: review.itemsFreed,
        // A post published with no person to decide it was published by the end of its wait
        byWait: review.state === REVIEW_STATE.Published && review.decidedBy === undefined,
        edited: review.edited,
        ...(review.expiresAt && { expiresAt: review.expiresAt.toISOString() }),
        ...(review.remindedAt && { remindedAt: review.remindedAt.toISOString() }),
        ...(review.decidedAt && { decidedAt: review.decidedAt.toISOString() }),
        ...(review.decidedBy && { decidedBy: review.decidedBy })
      }
    }),
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString()
  }
}

/** The HTTP error of a run that did not start, with the code the pages tell the user by. */
function refusal(failure: RunFailure): HttpException {
  switch (failure) {
    case RUN_FAILURE.Limit:
      return new HttpException(
        { code: API_ERROR_CODE.RunLimit, message: 'The runs of the last 24 hours are used up' },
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

/** The test post to one channel of a bot (the route `postTestToChannel` of the contracts). */
@Controller('bots/:botId/destinations/:destinationId/test-post')
@UseGuards(SignedIn)
export class ChannelTestController {
  constructor(@Inject(RUNS) private readonly runs: Runs) {}

  @Post()
  @BotNeeds(BOT_NEED.Edit)
  @HttpCode(200)
  send(
    @BotHolder() owner: BotHolding,
    @Param('botId') botId: string,
    @Param('destinationId') destinationId: string,
    @Body(new ZodValidationPipe(trySettingsChoiceSchema)) { settings }: TrySettingsChoice
  ): Answer<Run> {
    return this.runs.testChannel(owner, botId, destinationId, settings).then((result) => {
      if (!result.ok) throw refusal(result.error)
      return runAnswerOf(result.value)
    })
  }
}

/** How many readers the test post of a digest reaches, a number and never who (the route `readTestPostReaders` of the contracts, I-238). */
@Controller('bots/:botId/destinations/:destinationId/test-post')
@UseGuards(SignedIn)
export class ChannelTestReadersController {
  constructor(
    @Inject(BOTS) private readonly bots: Bots,
    @Inject(TEST_POST_AUDIENCE) private readonly audience: TestPostAudience
  ) {}

  @Get()
  @BotNeeds(BOT_NEED.Edit)
  async readers(
    @BotHolder() owner: BotHolding,
    @Param('botId') botId: string,
    @Param('destinationId') destinationId: string
  ): Promise<TestPostReaders> {
    const bot = await this.bots.read(owner, botId)
    if (!bot.ok) throw new NotFoundException('No such bot')
    return { readers: await this.audience.readersOf(bot.value, owner.id, destinationId) }
  }
}

/** A bot's runs (the routes `startRun`, `previewRun` and `listRuns` of the contracts). */
@Controller('bots/:botId/runs')
@UseGuards(SignedIn)
export class RunsController {
  constructor(@Inject(RUNS) private readonly runs: Runs) {}

  @Post()
  @BotNeeds(BOT_NEED.Edit)
  @HttpCode(200)
  start(@BotHolder() owner: BotHolding, @Param('botId') botId: string): Answer<Run> {
    return this.runs.runNow(owner, botId).then((result) => {
      if (!result.ok) throw refusal(result.error)
      return runAnswerOf(result.value)
    })
  }

  @Post('preview')
  @BotNeeds(BOT_NEED.Edit)
  @HttpCode(200)
  preview(
    @BotHolder() owner: BotHolding,
    @Param('botId') botId: string,
    @Body(new ZodValidationPipe(trySettingsChoiceSchema)) { settings }: TrySettingsChoice
  ): Answer<Run> {
    return this.runs.preview(owner, botId, settings).then((result) => {
      if (!result.ok) throw refusal(result.error)
      return runAnswerOf(result.value)
    })
  }

  @Get()
  @BotNeeds(BOT_NEED.View)
  list(@BotHolder() owner: BotHolding, @Param('botId') botId: string): Answer<RunList> {
    return this.runs.list(owner, botId).then((result) => {
      if (!result.ok) throw refusal(result.error)
      return { runs: result.value.map(runAnswerOf) }
    })
  }
}
