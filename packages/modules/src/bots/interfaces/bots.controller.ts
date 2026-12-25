import {
  BadRequestException,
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
  type AddDestination,
  addDestinationSchema,
  API_ERROR_CODE,
  type ApiErrorCode,
  type Bot,
  botNameSchema,
  type BotList,
  type BotName,
  createBotSchema,
  type CreateBot,
  destinationTokenSchema,
  requestSecretNameSchema,
  requestSecretSchema,
  type RequestSecret,
  type RequestSecretList,
  type RequestSecretStatus,
  type DestinationToken,
  type DestinationTokenStatus,
  type UpdateBot,
  updateBotSchema,
  VERSION_AUTHOR
} from '@quaerentor/contracts'
import type { Result } from '@quaerentor/kernel'
import { CurrentUser, SignedIn, type User } from '../../accounts/index.js'
import { BOT_IMAGES, type BotImages } from '../../bot-images/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { LIMIT } from '../../plans/index.js'
import { BOT_COPIES, type BotCopies } from '../application/bot-copies.js'
import { BOTS, type Bots } from '../application/bots.js'
import { CHANNEL_REFUSAL } from '../application/channel-check.js'
import {
  type ConnectFailure,
  DESTINATION_TOKENS,
  type DestinationTokens,
  TOKEN_FAILURE,
  type TokenFailure
} from '../application/destination-tokens.js'
import {
  REQUEST_SECRET_FAILURE,
  REQUEST_SECRETS,
  type RequestSecrets,
  type RequestSecretStatus as SavedSecret
} from '../application/request-secrets.js'
import {
  BOT_FAILURE,
  type BotFailure,
  type BotOverview,
  type LimitBreach,
  type StoredBot,
  type TokenStatus
} from '../application/stored-bot.js'

const secretAnswerOf = ({ name, hint, updatedAt }: SavedSecret): RequestSecretStatus => ({
  name,
  hint,
  updatedAt: updatedAt.toISOString()
})

const tokenAnswerOf = ({ destinationId, hint, updatedAt }: TokenStatus): DestinationTokenStatus => ({
  destinationId,
  hint,
  updatedAt: updatedAt.toISOString()
})

export const answerOf = (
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

/** What a channel's check refuses a token for, and how it is said to the user. */
const CHANNEL_REFUSALS: Readonly<
  Record<Exclude<TokenFailure, 'not-found' | 'not-configured' | 'unavailable'>, { code: ApiErrorCode; message: string }>
> = {
  [CHANNEL_REFUSAL.Token]: { code: API_ERROR_CODE.SecretRefused, message: 'Telegram refused the token' },
  [CHANNEL_REFUSAL.NotFound]: {
    code: API_ERROR_CODE.ChannelNotFound,
    message: 'Telegram does not show this channel to the bot of the token'
  },
  [CHANNEL_REFUSAL.NotAdmin]: {
    code: API_ERROR_CODE.ChannelNotAdmin,
    message: 'The bot is not an administrator of the channel'
  },
  [CHANNEL_REFUSAL.NoPostRight]: {
    code: API_ERROR_CODE.ChannelNoPostRight,
    message: 'The bot may not post messages in the channel'
  },
  [CHANNEL_REFUSAL.NoDeleteRight]: {
    code: API_ERROR_CODE.ChannelNoDeleteRight,
    message: 'The bot may not delete messages in the channel'
  },
  [CHANNEL_REFUSAL.NotForum]: {
    code: API_ERROR_CODE.ChannelNotForum,
    message: 'The address names a topic, and the chat is not a group with topics'
  },
  [CHANNEL_REFUSAL.TopicUnavailable]: {
    code: API_ERROR_CODE.ChannelTopicUnavailable,
    message: 'The topic of the group is closed or gone'
  }
}

/** The HTTP error of a token that was not saved. */
function tokenRefusal(failure: TokenFailure): Error {
  if (failure === TOKEN_FAILURE.NotFound) return new NotFoundException('No such bot or destination')
  if (failure === TOKEN_FAILURE.NotConfigured) return new ServiceUnavailableException('The secrets cannot be kept now')
  if (failure === CHANNEL_REFUSAL.Unavailable) {
    return new ServiceUnavailableException({
      code: API_ERROR_CODE.TelegramUnavailable,
      message: 'Telegram does not answer now'
    })
  }
  return new UnprocessableEntityException(CHANNEL_REFUSALS[failure])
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

const insecureFeed = (): Error =>
  new UnprocessableEntityException({
    code: API_ERROR_CODE.FeedNotHttps,
    message: 'A feed address must start with https://'
  })

/** The HTTP error of a channel that was not added. */
function connectRefusal(failure: ConnectFailure): Error {
  if (failure === TOKEN_FAILURE.InvalidDestination) {
    return new BadRequestException({
      code: API_ERROR_CODE.ValidationFailed,
      message: 'The bot has this channel already'
    })
  }
  if (typeof failure === 'object') return new ForbiddenException(LIMIT_REFUSAL[failure.limit])
  if (failure === BOT_FAILURE.InsecureFeed || failure === BOT_FAILURE.StaleVersion) return botRefusal(failure)
  if (failure === BOT_FAILURE.NoDraft || failure === BOT_FAILURE.DraftStale || failure === BOT_FAILURE.DraftBehind) {
    return botRefusal(failure)
  }
  return tokenRefusal(failure)
}

/** The HTTP error of a change of a bot that did not happen. */
export function botRefusal(error: BotFailure | LimitBreach): Error {
  if (typeof error === 'object') return new ForbiddenException(LIMIT_REFUSAL[error.limit])
  if (error === BOT_FAILURE.InsecureFeed) return insecureFeed()
  if (error === BOT_FAILURE.StaleVersion) {
    return new ConflictException('The bot was saved meanwhile; read it again before saving')
  }
  if (error === BOT_FAILURE.DraftStale) {
    return new ConflictException({
      code: API_ERROR_CODE.DraftStale,
      message: 'The draft was saved, published or discarded meanwhile; read it again'
    })
  }
  if (error === BOT_FAILURE.DraftBehind) {
    return new ConflictException({
      code: API_ERROR_CODE.DraftBehind,
      message: 'The live settings were saved since the draft was made'
    })
  }
  if (error === BOT_FAILURE.NoDraft) {
    return new NotFoundException({ code: API_ERROR_CODE.NoDraft, message: 'The bot has no draft' })
  }
  return new NotFoundException('No such bot')
}

/** The bot of a result, with the time of its next run, or the HTTP error of its failure. */
function botOf(result: Result<StoredBot, BotFailure | LimitBreach>, nextRunOf: (bot: StoredBot) => Date | null): Bot {
  if (result.ok) return answerOf(result.value, nextRunOf(result.value))
  throw botRefusal(result.error)
}

/** The signed-in user's bots (the routes `listBots` to `deleteBot` of the contracts). */
@Controller('bots')
@UseGuards(SignedIn)
export class BotsController {
  constructor(
    @Inject(BOTS) private readonly bots: Bots,
    @Inject(DESTINATION_TOKENS) private readonly tokens: DestinationTokens,
    @Inject(REQUEST_SECRETS) private readonly secrets: RequestSecrets,
    @Inject(BOT_COPIES) private readonly copies: BotCopies,
    @Inject(BOT_IMAGES) private readonly images: Pick<BotImages, 'discardOf'>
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
    return this.bots.duplicate(user, botId, body.name).then(async (result) => {
      if (result.ok) {
        await this.copies.copy(botId, result.value.id)
        // The sites that the duplicate took are in its first version, not a change of its own (I-207)
        await this.bots.recordSources(result.value.id, VERSION_AUTHOR.User, { into: 'first' })
      }
      return this.botOf(result)
    })
  }

  @Delete(':botId')
  delete(@CurrentUser() user: User, @Param('botId') botId: string): Answer<{ deleted: true }> {
    return this.bots.delete(user, botId).then(async (result) => {
      if (!result.ok) throw new NotFoundException('No such bot')
      // The pictures of its public profile go with it (task 25.2)
      await this.images.discardOf(botId)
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

  @Post(':botId/destinations')
  @HttpCode(200)
  addDestination(
    @CurrentUser() user: User,
    @Param('botId') botId: string,
    @Body(new ZodValidationPipe(addDestinationSchema)) body: AddDestination
  ): Answer<Bot> {
    return this.tokens.connect(user, botId, body).then((result) => {
      if (!result.ok) throw connectRefusal(result.error)
      return answerOf(result.value, this.bots.nextRunOf(result.value))
    })
  }

  @Get(':botId/request-secrets')
  listRequestSecrets(@CurrentUser() user: User, @Param('botId') botId: string): Answer<RequestSecretList> {
    return this.secrets.list(user, botId).then((result) => {
      if (!result.ok) throw tokenRefusal(result.error)
      return { secrets: result.value.map(secretAnswerOf) }
    })
  }

  @Put(':botId/request-secrets/:name')
  setRequestSecret(
    @CurrentUser() user: User,
    @Param('botId') botId: string,
    @Param('name', new ZodValidationPipe(requestSecretNameSchema)) name: string,
    @Body(new ZodValidationPipe(requestSecretSchema)) { value }: RequestSecret
  ): Answer<RequestSecretStatus> {
    return this.secrets.save(user, botId, name, value).then((result) => {
      if (!result.ok) {
        if (result.error === REQUEST_SECRET_FAILURE.Limit) {
          throw new ConflictException({
            code: API_ERROR_CODE.RequestSecretLimit,
            message: 'The bot keeps as many secrets as it may: take one away first'
          })
        }
        throw tokenRefusal(result.error)
      }
      return secretAnswerOf(result.value)
    })
  }

  @Delete(':botId/request-secrets/:name')
  deleteRequestSecret(
    @CurrentUser() user: User,
    @Param('botId') botId: string,
    @Param('name', new ZodValidationPipe(requestSecretNameSchema)) name: string
  ): Answer<{ deleted: true }> {
    return this.secrets.remove(user, botId, name).then((result) => {
      if (result.ok) return { deleted: true as const }
      if (result.error === TOKEN_FAILURE.NotFound) throw tokenRefusal(result.error)
      // The names of the places are the ids of the settings; no value is in them
      const places = result.error.uses.map((use) => `${use.itemId}/${use.requestId}`).join(', ')
      throw new ConflictException({
        code: API_ERROR_CODE.RequestSecretInUse,
        message: `A request uses the secret: ${places}`
      })
    })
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
