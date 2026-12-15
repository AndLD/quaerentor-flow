import {
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
  Param,
  Patch,
  Post,
  Put,
  UseGuards
} from '@nestjs/common'
import {
  API_ERROR_CODE,
  type ApiErrorCode,
  type Bot,
  botNameSchema,
  type BotList,
  type BotName,
  createBotSchema,
  type CreateBot,
  destinationTokenSchema,
  type DestinationToken,
  type DestinationTokenStatus,
  type UpdateBot,
  updateBotSchema
} from '@quaerentor/contracts'
import type { Result } from '@quaerentor/kernel'
import { CurrentUser, SignedIn, type User } from '../../accounts/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { LIMIT } from '../../plans/index.js'
import { BOTS, type Bots } from '../application/bots.js'
import {
  DESTINATION_TOKENS,
  type DestinationTokens,
  TOKEN_FAILURE,
  type TokenFailure
} from '../application/destination-tokens.js'
import {
  BOT_FAILURE,
  type BotFailure,
  type BotOverview,
  type LimitBreach,
  type StoredBot,
  type TokenStatus
} from '../application/stored-bot.js'

const tokenAnswerOf = ({ destinationId, hint, updatedAt }: TokenStatus): DestinationTokenStatus => ({
  destinationId,
  hint,
  updatedAt: updatedAt.toISOString()
})

const answerOf = (
  { id, name, state, pauseReason, version, configuration, tokens, createdAt, updatedAt }: StoredBot,
  nextRunAt: Date | null
): Bot => ({
  id,
  name,
  state,
  ...(pauseReason && { pauseReason }),
  version,
  ...(nextRunAt && { nextRunAt: nextRunAt.toISOString() }),
  configuration,
  tokens: tokens.map(tokenAnswerOf),
  createdAt: createdAt.toISOString(),
  updatedAt: updatedAt.toISOString()
})

/** The HTTP error of a token that was not saved. */
function tokenRefusal(failure: TokenFailure): Error {
  if (failure === TOKEN_FAILURE.Refused) return new UnprocessableEntityException('Telegram refused the token')
  if (failure === TOKEN_FAILURE.NotConfigured) return new ServiceUnavailableException('The secrets cannot be kept now')
  return new NotFoundException('No such bot or destination')
}

/** What a refused limit is told by, and how it is said to the user. */
const LIMIT_REFUSAL: Readonly<Record<LimitBreach['limit'], { code: ApiErrorCode; message: string }>> = {
  [LIMIT.Bots]: { code: API_ERROR_CODE.BotLimit, message: 'The plan allows no more bots' },
  [LIMIT.TopicsPerBot]: { code: API_ERROR_CODE.TopicLimit, message: 'The plan allows fewer topics in a bot' },
  [LIMIT.FixedItemsPerBot]: {
    code: API_ERROR_CODE.FixedItemLimit,
    message: 'The plan allows fewer fixed items in a bot'
  },
  [LIMIT.RetentionDays]: {
    code: API_ERROR_CODE.RetentionLimit,
    message: 'The plan allows a shorter retention period'
  }
}

const summaryOf = ({ nextRunAt, updatedAt, ...bot }: BotOverview): BotList['bots'][number] => ({
  ...bot,
  ...(nextRunAt && { nextRunAt: nextRunAt.toISOString() }),
  updatedAt: updatedAt.toISOString()
})

/** The bot of a result, with the time of its next run, or the HTTP error of its failure. */
function botOf(result: Result<StoredBot, BotFailure | LimitBreach>, nextRunOf: (bot: StoredBot) => Date | null): Bot {
  if (result.ok) return answerOf(result.value, nextRunOf(result.value))
  if (typeof result.error === 'object') throw new ForbiddenException(LIMIT_REFUSAL[result.error.limit])
  if (result.error === BOT_FAILURE.StaleVersion) {
    throw new ConflictException('The bot was saved meanwhile; read it again before saving')
  }
  throw new NotFoundException('No such bot')
}

/** The signed-in user's bots (the routes `listBots` to `deleteBot` of the contracts). */
@Controller('bots')
@UseGuards(SignedIn)
export class BotsController {
  constructor(
    @Inject(BOTS) private readonly bots: Bots,
    @Inject(DESTINATION_TOKENS) private readonly tokens: DestinationTokens
  ) {}

  private botOf(result: Result<StoredBot, BotFailure | LimitBreach>): Bot {
    return botOf(result, (bot) => this.bots.nextRunOf(bot))
  }

  @Get()
  list(@CurrentUser() user: User): Answer<BotList> {
    return this.bots.list(user).then((bots) => ({ bots: bots.map(summaryOf) }))
  }

  @Post()
  @HttpCode(200)
  create(@CurrentUser() user: User, @Body(new ZodValidationPipe(createBotSchema)) body: CreateBot): Answer<Bot> {
    return this.bots.create(user, body).then((result) => this.botOf(result))
  }

  @Get(':botId')
  read(@CurrentUser() user: User, @Param('botId') botId: string): Answer<Bot> {
    return this.bots.read(user, botId).then((result) => this.botOf(result))
  }

  @Put(':botId')
  update(
    @CurrentUser() user: User,
    @Param('botId') botId: string,
    @Body(new ZodValidationPipe(updateBotSchema)) body: UpdateBot
  ): Answer<Bot> {
    return this.bots.update(user, botId, body).then((result) => this.botOf(result))
  }

  @Patch(':botId')
  rename(
    @CurrentUser() user: User,
    @Param('botId') botId: string,
    @Body(new ZodValidationPipe(botNameSchema)) body: BotName
  ): Answer<Bot> {
    return this.bots.rename(user, botId, body.name).then((result) => this.botOf(result))
  }

  @Post(':botId/duplicate')
  @HttpCode(200)
  duplicate(
    @CurrentUser() user: User,
    @Param('botId') botId: string,
    @Body(new ZodValidationPipe(botNameSchema)) body: BotName
  ): Answer<Bot> {
    return this.bots.duplicate(user, botId, body.name).then((result) => this.botOf(result))
  }

  @Delete(':botId')
  delete(@CurrentUser() user: User, @Param('botId') botId: string): Answer<{ deleted: true }> {
    return this.bots.delete(user, botId).then((result) => {
      if (!result.ok) throw new NotFoundException('No such bot')
      return { deleted: true as const }
    })
  }

  @Post(':botId/pause')
  @HttpCode(200)
  pause(@CurrentUser() user: User, @Param('botId') botId: string): Answer<Bot> {
    return this.bots.pause(user, botId).then((result) => this.botOf(result))
  }

  @Post(':botId/resume')
  @HttpCode(200)
  resume(@CurrentUser() user: User, @Param('botId') botId: string): Answer<Bot> {
    return this.bots.resume(user, botId).then((result) => this.botOf(result))
  }

  @Put(':botId/destinations/:destinationId/token')
  setToken(
    @CurrentUser() user: User,
    @Param('botId') botId: string,
    @Param('destinationId') destinationId: string,
    @Body(new ZodValidationPipe(destinationTokenSchema)) body: DestinationToken
  ): Answer<DestinationTokenStatus> {
    return this.tokens.save(user, botId, destinationId, body.token).then((result) => {
      if (!result.ok) throw tokenRefusal(result.error)
      return tokenAnswerOf(result.value)
    })
  }

  @Delete(':botId/destinations/:destinationId/token')
  deleteToken(
    @CurrentUser() user: User,
    @Param('botId') botId: string,
    @Param('destinationId') destinationId: string
  ): Answer<{ deleted: true }> {
    return this.tokens.delete(user, botId, destinationId).then((result) => {
      if (!result.ok) throw tokenRefusal(result.error)
      return { deleted: true as const }
    })
  }
}
