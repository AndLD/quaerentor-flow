import {
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
  Param,
  Post,
  Put,
  UseGuards
} from '@nestjs/common'
import {
  type Bot,
  type BotList,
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
import { BOTS, type Bots } from '../application/bots.js'
import {
  DESTINATION_TOKENS,
  type DestinationTokens,
  TOKEN_FAILURE,
  type TokenFailure
} from '../application/destination-tokens.js'
import { BOT_FAILURE, type BotFailure, type StoredBot, type TokenStatus } from '../application/stored-bot.js'

const tokenAnswerOf = ({ destinationId, hint, updatedAt }: TokenStatus): DestinationTokenStatus => ({
  destinationId,
  hint,
  updatedAt: updatedAt.toISOString()
})

const answerOf = ({
  id,
  name,
  state,
  pauseReason,
  version,
  configuration,
  tokens,
  createdAt,
  updatedAt
}: StoredBot): Bot => ({
  id,
  name,
  state,
  ...(pauseReason && { pauseReason }),
  version,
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

/** The bot of a result, or the HTTP error of its failure. */
function botOf(result: Result<StoredBot, BotFailure>): Bot {
  if (result.ok) return answerOf(result.value)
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

  @Get()
  list(@CurrentUser() user: User): Answer<BotList> {
    return this.bots
      .list(user)
      .then((bots) => ({ bots: bots.map((bot) => ({ ...bot, updatedAt: bot.updatedAt.toISOString() })) }))
  }

  @Post()
  @HttpCode(200)
  create(@CurrentUser() user: User, @Body(new ZodValidationPipe(createBotSchema)) body: CreateBot): Answer<Bot> {
    return this.bots.create(user, body).then(answerOf)
  }

  @Get(':botId')
  read(@CurrentUser() user: User, @Param('botId') botId: string): Answer<Bot> {
    return this.bots.read(user, botId).then(botOf)
  }

  @Put(':botId')
  update(
    @CurrentUser() user: User,
    @Param('botId') botId: string,
    @Body(new ZodValidationPipe(updateBotSchema)) body: UpdateBot
  ): Answer<Bot> {
    return this.bots.update(user, botId, body).then(botOf)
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
    return this.bots.pause(user, botId).then(botOf)
  }

  @Post(':botId/resume')
  @HttpCode(200)
  resume(@CurrentUser() user: User, @Param('botId') botId: string): Answer<Bot> {
    return this.bots.resume(user, botId).then(botOf)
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
