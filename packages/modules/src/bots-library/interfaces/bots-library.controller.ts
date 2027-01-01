import {
  Body,
  Controller,
  Delete,
  ConflictException,
  ForbiddenException,
  Get,
  Header,
  HttpCode,
  HttpException,
  HttpStatus,
  Inject,
  NotFoundException,
  Param,
  Post,
  Put,
  Redirect,
  Req,
  UnprocessableEntityException,
  UseGuards
} from '@nestjs/common'
import {
  API_ERROR_CODE,
  type Avatar,
  avatarSchema,
  BOT_REVIEW_STATE,
  type BotImageSlot,
  botImageSlotSchema,
  type BotLike,
  type BotProfile,
  type CopiedBot,
  type CopyCheck,
  type CopyPublicBot,
  copyPublicBotSchema,
  type LibraryLanding,
  landingLanguageSchema,
  type LibraryPage,
  type LibrarySearch,
  librarySearchSchema,
  type MyLikes,
  type MyLikesQuestion,
  myLikesQuestionSchema,
  type PublicBot,
  type PublicBotRuns,
  PUBLISH_BLOCK,
  type TagSuggestions,
  type UpdateBotProfile,
  updateBotProfileSchema
} from '@quaerentor/contracts'
import type { Result } from '@quaerentor/kernel'
import { CurrentUser, rethrowAccountError, SignedIn, type User } from '../../accounts/index.js'
import { BOT_IMAGES, type BotImages } from '../../bot-images/index.js'
import {
  BOT_NEED,
  BotHolder,
  type BotHolding,
  BotNeeds,
  MANAGER_ACT,
  MANAGER_NOTICES,
  type ManagerAct,
  type ManagerNoticing,
  tellOwner
} from '../../bot-access/index.js'
import { botRefusal } from '../../bots/index.js'
import { LIMIT_KIND, LimitedByAddress } from '../../http/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { LIBRARY_LIKES, LIKE_FAILURE, type LibraryLikes, type LikeFailure } from '../application/library-likes.js'
import { LIBRARY_LIST, type LibraryList } from '../application/library-list.js'
import { BOT_COPIER, type BotCopier, COPY_FAILURE } from '../application/bot-copier.js'
import { BOTS_LIBRARY, type BotsLibrary, PROFILE_FAILURE, type ProfileFailure } from '../application/bots-library.js'
import { CHANNEL_JOIN, type ChannelJoin } from '../application/channel-join.js'
import { CHANNEL_REFUSAL, type ChannelRefusal } from '../application/public-channels.js'

const REFUSAL_MESSAGE = {
  [PUBLISH_BLOCK.BotBlocked]: 'An admin blocked this bot, so it cannot be published',
  [PUBLISH_BLOCK.UserMayNotPublish]: 'An admin took the right to publish bots from this account',
  [PUBLISH_BLOCK.AccountNotActive]: 'This account cannot publish bots now',
  [PUBLISH_BLOCK.AuthorUnnamed]: 'Set a name in the profile, or publish the bot anonymously'
} as const

const CHANNEL_REFUSAL_MESSAGE = {
  [CHANNEL_REFUSAL.NotOffered]: 'Only a live Telegram channel of the bot, with no topic, may be shown on its page',
  [CHANNEL_REFUSAL.LinkNeeded]: 'A private channel needs the invitation link of Telegram that people join it by',
  [CHANNEL_REFUSAL.LinkRefused]:
    'The link must be an invitation link of Telegram (https://t.me/+… or https://t.me/joinchat/…), and a channel with a public name takes none',
  [CHANNEL_REFUSAL.NameNeeded]: 'A private channel needs a name to be shown by',
  [CHANNEL_REFUSAL.Repeated]: 'A channel is named once'
} as const satisfies Record<ChannelRefusal, string>

/** The HTTP error of a change of the profile that did not happen. */
function profileRefusal(failure: ProfileFailure): Error {
  if (failure === PROFILE_FAILURE.NotFound) return new NotFoundException('No such bot')
  if (typeof failure === 'object' && 'channel' in failure) {
    return new UnprocessableEntityException({
      code: API_ERROR_CODE.PublicChannelRefused,
      message: CHANNEL_REFUSAL_MESSAGE[failure.channel]
    })
  }
  if (failure === PROFILE_FAILURE.Busy) {
    return new ConflictException({
      code: API_ERROR_CODE.ProfileBusy,
      message: 'The profile was changed by another request meanwhile: try again'
    })
  }
  if (failure === PROFILE_FAILURE.NotPublished) {
    return new ConflictException({
      code: API_ERROR_CODE.BotNotPublished,
      message: 'This bot is not in the bots library: publish it first'
    })
  }
  if (failure === PROFILE_FAILURE.UpdateWaits) {
    return new ConflictException({
      code: API_ERROR_CODE.UpdateWaiting,
      message:
        'An admin reads the update of this bot: it is asked for again after they decide, or when you take it back'
    })
  }
  if (failure === PROFILE_FAILURE.NoUpdateWaits) {
    return new ConflictException({
      code: API_ERROR_CODE.NoUpdateWaiting,
      message: 'No update of this bot waits for an admin'
    })
  }
  if (failure === PROFILE_FAILURE.Unreadable) {
    return new UnprocessableEntityException({
      code: API_ERROR_CODE.BotUnreadable,
      message: 'The settings of this bot are saved in a form that this version cannot read, so it is not published'
    })
  }
  if (failure === PROFILE_FAILURE.AuthorUnnamed) {
    return new UnprocessableEntityException({
      code: API_ERROR_CODE.AuthorNameMissing,
      message: REFUSAL_MESSAGE[PUBLISH_BLOCK.AuthorUnnamed]
    })
  }
  const why = failure.reason === null ? '' : `: ${failure.reason}`
  return new ForbiddenException({
    code: API_ERROR_CODE.PublishRefused,
    message: `${REFUSAL_MESSAGE[failure.refused]}${why}`
  })
}

/** The parts of a request that say whether a visit is a person's press. */
interface VisitRequest {
  readonly method: string
  readonly headers: Readonly<Record<string, string | string[] | undefined>>
}

const profileOf = (result: Result<BotProfile, ProfileFailure>): BotProfile => {
  if (result.ok) return result.value
  throw profileRefusal(result.error)
}

/** The slot of a path, or a 404 for a word that names none. */
function slotOf(slot: string): BotImageSlot {
  const found = botImageSlotSchema.safeParse(slot)
  if (!found.success) throw new NotFoundException('No such picture')
  return found.data
}

/**
 * The public profile of a bot, its pictures and its preview (the routes `getBotProfile`, `updateBotProfile`, `previewBot`, `previewBotRuns`, `setBotImage` and
 * `removeBotImage` of the contracts): the owner's, and a manager's, who acts under the owner's name and by the owner's rights, so that the review, a block and
 * the right to publish are those of the owner's account (task I-233); the owner is told at once what a manager did. A body of a picture holds a photo, so none
 * is ever logged.
 */
@Controller('bots')
@UseGuards(SignedIn)
@BotNeeds(BOT_NEED.Manage)
export class BotProfileController {
  constructor(
    @Inject(BOTS_LIBRARY) private readonly library: BotsLibrary,
    @Inject(BOT_IMAGES) private readonly images: Pick<BotImages, 'set' | 'remove'>,
    @Inject(MANAGER_NOTICES) private readonly notices: ManagerNoticing
  ) {}

  @Get(':botId/profile/preview')
  @Header('Cache-Control', 'no-store')
  preview(@BotHolder() owner: BotHolding, @Param('botId') botId: string): Answer<PublicBot> {
    return this.library.previewOf(owner.id, botId).then((bot) => {
      if (bot === null) throw new NotFoundException('No such bot')
      return bot
    })
  }

  @Get(':botId/profile/preview/runs')
  @Header('Cache-Control', 'no-store')
  previewRuns(@BotHolder() owner: BotHolding, @Param('botId') botId: string): Answer<PublicBotRuns> {
    return this.library.previewRuns(owner.id, botId).then((runs) => {
      if (runs === null) throw new NotFoundException('No such bot')
      return runs
    })
  }

  @Put(':botId/profile/images/:slot')
  setImage(
    @BotHolder() owner: BotHolding,
    @Param('botId') botId: string,
    @Param('slot') slot: string,
    @Body(new ZodValidationPipe(avatarSchema)) { image }: Avatar
  ): Answer<BotProfile> {
    const wanted = slotOf(slot)
    return this.images.set(owner.id, botId, wanted, image).then((found) => {
      if (!found) throw new NotFoundException('No such bot')
      return this.library.profileOf(owner.id, botId).then(profileOf)
    }, rethrowAccountError)
  }

  @Delete(':botId/profile/images/:slot')
  removeImage(
    @BotHolder() owner: BotHolding,
    @Param('botId') botId: string,
    @Param('slot') slot: string
  ): Answer<BotProfile> {
    const wanted = slotOf(slot)
    return this.images.remove(owner.id, botId, wanted).then((found) => {
      if (!found) throw new NotFoundException('No such bot')
      return this.library.profileOf(owner.id, botId).then(profileOf)
    }, rethrowAccountError)
  }

  @Post(':botId/profile/snapshot')
  @HttpCode(200)
  updateSnapshot(@BotHolder() owner: BotHolding, @Param('botId') botId: string): Answer<BotProfile> {
    return this.library.updateSnapshot(owner.id, botId).then(async (result) => {
      const profile = profileOf(result)
      await tellOwner(this.notices, owner, botId, MANAGER_ACT.LibraryUpdated)
      return profile
    })
  }

  @Delete(':botId/profile/snapshot')
  takeBackUpdate(@BotHolder() owner: BotHolding, @Param('botId') botId: string): Answer<BotProfile> {
    return this.library.takeBackUpdate(owner.id, botId).then(profileOf)
  }

  @Get(':botId/profile')
  read(@BotHolder() owner: BotHolding, @Param('botId') botId: string): Answer<BotProfile> {
    return this.library.profileOf(owner.id, botId).then(profileOf)
  }

  @Put(':botId/profile')
  async update(
    @BotHolder() owner: BotHolding,
    @Param('botId') botId: string,
    @Body(new ZodValidationPipe(updateBotProfileSchema)) body: UpdateBotProfile
  ): Promise<BotProfile> {
    // A manager's change is told by what it changed: whether the bot is in the library, and whether the author's name shows
    const before = owner.botAccess === undefined ? null : await this.library.profileOf(owner.id, botId)
    const profile = profileOf(await this.library.update(owner.id, botId, body))
    if (before?.ok) await tellOwner(this.notices, owner, botId, ...profileActs(before.value, profile, body))
    return profile
  }
}

/** What a change of the profile did that the owner is told of. */
function profileActs(before: BotProfile, after: BotProfile, body: UpdateBotProfile): readonly ManagerAct[] {
  // A bot that an admin rejected is asked for again by the same switch, with nothing changed in the profile
  const askedAgain = body.published === true && before.review === BOT_REVIEW_STATE.Rejected
  return [
    ...(after.published && (!before.published || askedAgain) ? [MANAGER_ACT.Published] : []),
    ...(!after.published && before.published ? [MANAGER_ACT.TakenOut] : []),
    ...(after.anonymous !== before.anonymous
      ? [after.anonymous ? MANAGER_ACT.AuthorHidden : MANAGER_ACT.AuthorShown]
      : [])
  ]
}

/** The bots library as everyone reads it, open to everyone and never cached, so that a block of an admin works at once (the routes `getPublicBot` and `getPublicBotRuns`). How often one address asks is limited (I-198): a bot's page is an opening of a page, its runs are a request. */
@Controller('bots-library/bots')
@BotNeeds(BOT_NEED.Library)
export class PublicBotsController {
  constructor(
    @Inject(BOTS_LIBRARY) private readonly library: BotsLibrary,
    @Inject(CHANNEL_JOIN) private readonly join: ChannelJoin
  ) {}

  /**
   * The button of a channel that the owner chose to show (the route `joinPublicBotChannel`, I-243): counts the press and sends the browser on to the link stored
   * for the channel, and to no address taken from the request. Never cached, so that every press reaches the count and a channel switched off is gone at once.
   */
  @Get(':botId/channels/:channelId/join')
  @LimitedByAddress(LIMIT_KIND.Request)
  @Header('Cache-Control', 'no-store')
  @Header('Referrer-Policy', 'no-referrer')
  @Redirect()
  async joinChannel(
    @Param('botId') botId: string,
    @Param('channelId') channelId: string,
    @Req() request: VisitRequest
  ): Promise<{ url: string }> {
    const header = (name: string): string | undefined => {
      const value = request.headers[name]
      return Array.isArray(value) ? value[0] : value
    }
    const link = await this.join.join(botId, channelId, {
      method: request.method,
      userAgent: header('user-agent'),
      purpose: header('sec-purpose') ?? header('purpose') ?? header('x-purpose')
    })
    if (link === null) throw new NotFoundException('No such channel')
    return { url: link }
  }

  @Get(':botId')
  @LimitedByAddress(LIMIT_KIND.Page)
  @Header('Cache-Control', 'no-store')
  read(@Param('botId') botId: string): Answer<PublicBot> {
    return this.library.publicBot(botId).then((bot) => {
      if (bot === null) throw new NotFoundException('No such bot')
      return bot
    })
  }

  @Get(':botId/runs')
  @LimitedByAddress(LIMIT_KIND.Request)
  @Header('Cache-Control', 'no-store')
  runs(@Param('botId') botId: string): Answer<PublicBotRuns> {
    return this.library.publicRuns(botId).then((runs) => {
      if (runs === null) throw new NotFoundException('No such bot')
      return runs
    })
  }
}

/** The list of the bots library as everyone reads it, open to everyone and never cached (the routes `searchPublicBots` and `getLandingBots`). */
@Controller('bots-library')
export class PublicLibraryController {
  constructor(@Inject(LIBRARY_LIST) private readonly list: LibraryList) {}

  @Post('search')
  @LimitedByAddress(LIMIT_KIND.Page)
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  search(@Body(new ZodValidationPipe(librarySearchSchema)) search: LibrarySearch): Answer<LibraryPage> {
    return this.list.search(search)
  }

  /** The bots of the landing page's list of a language, public now, as cards, in the admin's order (the route `getLandingBots`, task 25.8, I-234). */
  @Get('landing/:language')
  @Header('Cache-Control', 'no-store')
  landing(@Param('language') language: string): Answer<LibraryLanding> {
    const known = landingLanguageSchema.safeParse(language)
    if (!known.success) throw new NotFoundException('No such language')
    return this.list.landing(known.data)
  }
}

/** The tags that other users' public bots use, for the tags in a bot's settings (the route `getTagSuggestions`). */
@Controller('bots-library/tag-suggestions')
@UseGuards(SignedIn)
export class TagSuggestionsController {
  constructor(@Inject(BOTS_LIBRARY) private readonly library: BotsLibrary) {}

  @Get()
  @LimitedByAddress(LIMIT_KIND.Request)
  @Header('Cache-Control', 'no-store')
  read(@CurrentUser() user: User): Answer<TagSuggestions> {
    return this.library.tagSuggestions(user.id)
  }
}

/** The HTTP error of a like that was not made or taken back. */
function likeRefusal(failure: LikeFailure): Error {
  switch (failure) {
    case LIKE_FAILURE.NotFound:
      return new NotFoundException('No such bot')
    case LIKE_FAILURE.OwnBot:
      return new ConflictException({
        code: API_ERROR_CODE.OwnBotLike,
        message: 'The like of the owner of a bot counts for nothing, so none is made'
      })
    case LIKE_FAILURE.TooMany:
      return new HttpException(
        { code: API_ERROR_CODE.TooManyAttempts, message: 'Too many requests: try again a little later' },
        HttpStatus.TOO_MANY_REQUESTS
      )
  }
}

function likeOf<T>(result: Result<T, LikeFailure>): T {
  if (result.ok) return result.value
  throw likeRefusal(result.error)
}

/**
 * The likes of a signed-in user for the bots of the library (the routes `likeBot`, `unlikeBot` and `getMyLikes`), never cached. Nobody is shown who
 * liked a bot; a user asks for their own state only. A bot that is not public is not found, whoever asks.
 */
@Controller('bots-library')
@UseGuards(SignedIn)
@BotNeeds(BOT_NEED.Library)
export class BotLikesController {
  constructor(@Inject(LIBRARY_LIKES) private readonly likes: LibraryLikes) {}

  @Put('bots/:botId/like')
  @Header('Cache-Control', 'no-store')
  like(@CurrentUser() user: User, @Param('botId') botId: string): Answer<BotLike> {
    return this.likes.like(user.id, botId).then(likeOf)
  }

  @Delete('bots/:botId/like')
  @Header('Cache-Control', 'no-store')
  unlike(@CurrentUser() user: User, @Param('botId') botId: string): Answer<BotLike> {
    return this.likes.unlike(user.id, botId).then(likeOf)
  }

  @Post('likes/mine')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  mine(
    @CurrentUser() user: User,
    @Body(new ZodValidationPipe(myLikesQuestionSchema)) { botIds }: MyLikesQuestion
  ): Answer<MyLikes> {
    return this.likes.mine(user.id, botIds).then(likeOf)
  }
}

/**
 * The copy of a public bot to the signed-in user (the routes `checkPublicBotCopy` and `copyPublicBot`): what the plan says of it before it is made, and the
 * copy itself. A bot that is not public is not found, whoever asks.
 */
@Controller('bots-library/bots')
@UseGuards(SignedIn)
@BotNeeds(BOT_NEED.Library)
export class CopyBotController {
  constructor(@Inject(BOT_COPIER) private readonly copier: BotCopier) {}

  @Get(':botId/copy')
  @Header('Cache-Control', 'no-store')
  check(@CurrentUser() user: User, @Param('botId') botId: string): Answer<CopyCheck> {
    return this.copier.check(user.id, botId).then((check) => {
      if (check === null) throw new NotFoundException('No such bot')
      return check
    })
  }

  @Post(':botId/copy')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  copy(
    @CurrentUser() user: User,
    @Param('botId') botId: string,
    @Body(new ZodValidationPipe(copyPublicBotSchema)) body: CopyPublicBot
  ): Answer<CopiedBot> {
    return this.copier.copy(user, botId, body.id).then((result) => {
      if (result.ok) return result.value
      if (typeof result.error === 'object') throw botRefusal(result.error)
      if (result.error === COPY_FAILURE.NotFound) throw new NotFoundException('No such bot')
      if (result.error === COPY_FAILURE.Own) {
        throw new ConflictException({
          code: API_ERROR_CODE.OwnBotCopy,
          message: 'This bot is yours: copy it in the cabinet'
        })
      }
      throw new UnprocessableEntityException({
        code: API_ERROR_CODE.BotNotCopyable,
        message: 'What the public sees of this bot does not make a bot that works'
      })
    })
  }
}
