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
import {
  BOT_ACCESS,
  BOT_GIFTS,
  BOT_NEED,
  BotHolder,
  type BotGifting,
  BotNeeds,
  GIFT_KIND,
  MANAGER_ACT,
  MANAGER_NOTICES,
  type ManagerNoticing,
  noteGift,
  tellOwner
} from '../../bot-access/index.js'
import { LIMIT } from '../../plans/index.js'
import { BOT_COPIES, type BotCopies } from '../application/bot-copies.js'
import { BOTS, type BotOwner, type Bots } from '../application/bots.js'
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

const secretAnswerOf = ({ name, hint, updatedAt, origins, unbound }: SavedSecret): RequestSecretStatus => ({
  name,
  hint,
  updatedAt: updatedAt.toISOString(),
  origins: [...origins],
  unbound: [...unbound]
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

/**
 * The bot as the one who asks may read it: an editor or a viewer is told which channels have a token, and not the last characters of it, which the owner and a
 * manager see (tasks 22.1, I-233).
 */
export const seenBy = (bot: Bot, holder?: Pick<BotOwner, 'botAccess'>): Bot =>
  holder?.botAccess === undefined || holder.botAccess === BOT_ACCESS.Manager
    ? bot
    : { ...bot, tokens: bot.tokens.map((token) => ({ ...token, hint: '' })) }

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
  if (
    failure === BOT_FAILURE.InsecureFeed ||
    failure === BOT_FAILURE.StaleVersion ||
    failure === BOT_FAILURE.ChannelsOwnerOnly ||
    failure === BOT_FAILURE.PausedByPlan
  ) {
    return botRefusal(failure)
  }
  if (failure === BOT_FAILURE.NoDraft || failure === BOT_FAILURE.DraftStale || failure === BOT_FAILURE.DraftBehind) {
    return botRefusal(failure)
  }
  return tokenRefusal(failure)
}

/** The HTTP error of a change of a bot that did not happen. */
export function botRefusal(error: BotFailure | LimitBreach): Error {
  if (typeof error === 'object') return new ForbiddenException(LIMIT_REFUSAL[error.limit])
  if (error === BOT_FAILURE.InsecureFeed) return insecureFeed()
  if (error === BOT_FAILURE.PausedByPlan) {
    return new ConflictException({
      code: API_ERROR_CODE.BotPausedByPlan,
      message: 'The plan paused this bot and has no room for it: choose what stays active'
    })
  }
  if (error === BOT_FAILURE.StaleVersion) {
    return new ConflictException('The bot was saved meanwhile; read it again before saving')
  }
  if (error === BOT_FAILURE.DraftStale) {
    return new ConflictException({
      code: API_ERROR_CODE.DraftStale,
      message: 'The draft was saved, published or discarded meanwhile; read it again'
    })
  }
  if (error === BOT_FAILURE.ChannelsOwnerOnly) {
    return new ForbiddenException({
      code: API_ERROR_CODE.BotChannelsOwnerOnly,
      message:
        'Only the owner of the bot changes where it posts: an editor changes no channel, and a manager not the digest'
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

/** Where each destination posts, by its id: the network and the address. */
const placesOf = (destinations: readonly { id: string; network: string; channel: string }[]): Map<string, string> =>
  new Map(destinations.map(({ id, network, channel }) => [id, `${network} ${channel}`]))

/** The bot of a result, with the time of its next run, or the HTTP error of its failure. */
async function botOf(
  result: Result<StoredBot, BotFailure | LimitBreach>,
  nextRunOf: (bot: StoredBot) => Promise<Date | null>
): Promise<Bot> {
  if (result.ok) return answerOf(result.value, await nextRunOf(result.value))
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
    @Inject(BOT_IMAGES) private readonly images: Pick<BotImages, 'discardOf'>,
    @Inject(MANAGER_NOTICES) private readonly notices: ManagerNoticing,
    @Inject(BOT_GIFTS) private readonly gifts: BotGifting
  ) {}

  private async botOf(result: Result<StoredBot, BotFailure | LimitBreach>, holder?: BotOwner): Promise<Bot> {
    return seenBy(await botOf(result, (bot) => this.bots.nextRunOf(bot, holder?.by === undefined)), holder)
  }

  /** The channels the bot has now, each by its id with its network and address, read only for a manager, whose save is told to the owner by what it changed. */
  private async channelsBefore(owner: BotOwner, botId: string): Promise<ReadonlyMap<string, string> | undefined> {
    if (owner.botAccess !== BOT_ACCESS.Manager) return undefined
    const bot = await this.bots.read(owner, botId)
    return bot.ok ? placesOf(bot.value.configuration.destinations) : undefined
  }

  /** What a manager's save did to the channels, told to the owner: the ones that were added and the ones that were taken away. */
  private async tellChannelChanges(
    owner: BotOwner,
    botId: string,
    request: UpdateBot,
    before: ReadonlyMap<string, string> | undefined
  ): Promise<void> {
    if (before === undefined) return
    // A channel moved to another address is one taken away and one added: the token stays and posts elsewhere
    const after = placesOf(request.configuration.destinations)
    await tellOwner(
      this.notices,
      owner,
      botId,
      ...([...after].some(([id, place]) => before.get(id) !== place) ? [MANAGER_ACT.ChannelAdded] : []),
      ...([...before].some(([id, place]) => after.get(id) !== place) ? [MANAGER_ACT.ChannelRemoved] : [])
    )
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
  @BotNeeds(BOT_NEED.View)
  read(@BotHolder() owner: BotOwner, @Param('botId') botId: string): Answer<Bot> {
    return this.bots.read(owner, botId).then((result) => this.botOf(result, owner))
  }

  @Put(':botId')
  @BotNeeds(BOT_NEED.Edit)
  update(
    @BotHolder() owner: BotOwner,
    @Param('botId') botId: string,
    @Body(new ZodValidationPipe(updateBotSchema)) body: UpdateBot
  ): Answer<Bot> {
    return this.channelsBefore(owner, botId).then((before) =>
      this.bots.update(owner, botId, body).then(async (result) => {
        const answer = await this.botOf(result, owner)
        await this.tellChannelChanges(owner, botId, body, before)
        return answer
      })
    )
  }

  @Patch(':botId')
  @BotNeeds(BOT_NEED.Edit)
  rename(
    @BotHolder() owner: BotOwner,
    @Param('botId') botId: string,
    @Body(new ZodValidationPipe(botNameSchema)) body: BotName
  ): Answer<Bot> {
    return this.bots.rename(owner, botId, body.name).then((result) => this.botOf(result, owner))
  }

  @Post(':botId/duplicate')
  @BotNeeds(BOT_NEED.View)
  @HttpCode(200)
  duplicate(
    @BotHolder() holder: BotOwner,
    @Param('botId') botId: string,
    @Body(new ZodValidationPipe(botNameSchema)) body: BotName,
    @CurrentUser() user: User = holder as User
  ): Answer<Bot> {
    // The copy is the user's own bot, by their plan, whether the bot is theirs or one they are a guest of (task 22.1)
    return this.bots
      .duplicate(
        holder,
        botId,
        body.name,
        user,
        // A guest's copy leaves out what the owner keeps private: the address of such a feed may hold a key
        holder.botAccess === undefined ? undefined : (configuration) => this.copies.withoutPrivate(botId, configuration)
      )
      .then(async (result) => {
        if (result.ok) {
          await this.copies.copy(botId, result.value.id)
          // The sites that the duplicate took are in its first version, not a change of its own (I-207)
          await this.bots.recordSources(result.value.id, VERSION_AUTHOR.User, { into: 'first', authorUserId: user.id })
        }
        return this.botOf(result)
      })
  }

  @Delete(':botId')
  @BotNeeds(BOT_NEED.Owner)
  delete(@BotHolder() owner: BotOwner, @Param('botId') botId: string): Answer<{ deleted: true }> {
    return this.bots.delete(owner, botId).then(async (result) => {
      if (!result.ok) throw new NotFoundException('No such bot')
      // The pictures of its public profile go with it (task 25.2)
      await this.images.discardOf(botId)
      return { deleted: true as const }
    })
  }

  @Post(':botId/pause')
  @BotNeeds(BOT_NEED.Edit)
  @HttpCode(200)
  pause(@BotHolder() owner: BotOwner, @Param('botId') botId: string): Answer<Bot> {
    return this.bots.pause(owner, botId).then((result) => this.botOf(result, owner))
  }

  @Post(':botId/resume')
  @BotNeeds(BOT_NEED.Edit)
  @HttpCode(200)
  resume(@BotHolder() owner: BotOwner, @Param('botId') botId: string): Answer<Bot> {
    return this.bots.resume(owner, botId).then((result) => this.botOf(result, owner))
  }

  @Post(':botId/destinations')
  @BotNeeds(BOT_NEED.Manage)
  @HttpCode(200)
  addDestination(
    @BotHolder() owner: BotOwner,
    @Param('botId') botId: string,
    @Body(new ZodValidationPipe(addDestinationSchema)) body: AddDestination
  ): Answer<Bot> {
    return this.tokens.connect(owner, botId, body).then(async (result) => {
      if (!result.ok) throw connectRefusal(result.error)
      await noteGift(this.gifts, owner, botId, GIFT_KIND.ChannelToken, body.destination.id)
      await tellOwner(this.notices, owner, botId, MANAGER_ACT.ChannelAdded, MANAGER_ACT.TokenGiven)
      return seenBy(answerOf(result.value, await this.bots.nextRunOf(result.value, owner.by === undefined)), owner)
    })
  }

  /** Names, the origins each is given for and those it lacks, to a guest as well, so that an editor sees that the owner has to give a key; a hint only to the owner (22.2). */
  @Get(':botId/request-secrets')
  @BotNeeds(BOT_NEED.View)
  listRequestSecrets(@BotHolder() owner: BotOwner, @Param('botId') botId: string): Answer<RequestSecretList> {
    return this.secrets.list(owner, botId).then((result) => {
      if (!result.ok) throw tokenRefusal(result.error)
      return { secrets: result.value.map(secretAnswerOf) }
    })
  }

  @Put(':botId/request-secrets/:name')
  @BotNeeds(BOT_NEED.Manage)
  setRequestSecret(
    @BotHolder() owner: BotOwner,
    @Param('botId') botId: string,
    @Param('name', new ZodValidationPipe(requestSecretNameSchema)) name: string,
    @Body(new ZodValidationPipe(requestSecretSchema)) { value, origins }: RequestSecret
  ): Answer<RequestSecretStatus> {
    return this.secrets.save(owner, botId, name, value, origins).then(async (result) => {
      if (!result.ok) {
        if (result.error === REQUEST_SECRET_FAILURE.Limit) {
          throw new ConflictException({
            code: API_ERROR_CODE.RequestSecretLimit,
            message: 'The bot keeps as many secrets as it may: take one away first'
          })
        }
        throw tokenRefusal(result.error)
      }
      await noteGift(this.gifts, owner, botId, GIFT_KIND.RequestSecret, name)
      await tellOwner(this.notices, owner, botId, MANAGER_ACT.SecretGiven)
      return secretAnswerOf(result.value)
    })
  }

  @Delete(':botId/request-secrets/:name')
  @BotNeeds(BOT_NEED.Manage)
  deleteRequestSecret(
    @BotHolder() owner: BotOwner,
    @Param('botId') botId: string,
    @Param('name', new ZodValidationPipe(requestSecretNameSchema)) name: string
  ): Answer<{ deleted: true }> {
    return this.secrets.remove(owner, botId, name).then(async (result) => {
      if (result.ok) {
        await this.gifts.taken(botId, GIFT_KIND.RequestSecret, name)
        await tellOwner(this.notices, owner, botId, MANAGER_ACT.SecretRemoved)
        return { deleted: true as const }
      }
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
  @BotNeeds(BOT_NEED.Manage)
  setToken(
    @BotHolder() owner: BotOwner,
    @Param('botId') botId: string,
    @Param('destinationId') destinationId: string,
    @Body(new ZodValidationPipe(destinationTokenSchema)) body: DestinationToken
  ): Answer<DestinationTokenStatus> {
    return this.tokens.save(owner, botId, destinationId, body.token).then(async (result) => {
      if (!result.ok) throw tokenRefusal(result.error)
      await noteGift(this.gifts, owner, botId, GIFT_KIND.ChannelToken, destinationId)
      await tellOwner(this.notices, owner, botId, MANAGER_ACT.TokenGiven)
      return tokenAnswerOf(result.value)
    })
  }

  @Delete(':botId/destinations/:destinationId/token')
  @BotNeeds(BOT_NEED.Manage)
  deleteToken(
    @BotHolder() owner: BotOwner,
    @Param('botId') botId: string,
    @Param('destinationId') destinationId: string
  ): Answer<{ deleted: true }> {
    return this.tokens.delete(owner, botId, destinationId).then(async (result) => {
      if (!result.ok) throw tokenRefusal(result.error)
      await this.gifts.taken(botId, GIFT_KIND.ChannelToken, destinationId)
      await tellOwner(this.notices, owner, botId, MANAGER_ACT.TokenRemoved)
      return { deleted: true as const }
    })
  }
}
