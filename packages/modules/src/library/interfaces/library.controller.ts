import { BOT_NEED, BotHolder, BotNeeds, type BotHolding } from '../../bot-access/index.js'
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  Post,
  UnprocessableEntityException,
  UseGuards
} from '@nestjs/common'
import {
  type AddBotSource,
  addBotSourceSchema,
  API_ERROR_CODE,
  type AutomaticSources,
  type BotSource,
  type BotSourceList,
  FEED_STATE,
  type Library,
  type LibrarySource,
  type MarkBotSource,
  markBotSourceSchema,
  type RemoveBotSource,
  removeBotSourceSchema
} from '@quaerentor/contracts'
import type { Result } from '@quaerentor/kernel'
import { CurrentUser, SignedIn, type User } from '../../accounts/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import {
  BOT_LIBRARY,
  BOT_LIBRARY_FAILURE,
  type BotLibrary,
  type BotLibraryFailure
} from '../application/bot-library.js'
import { shownNameOf } from '../application/public-sources.js'
import type { LibraryEntry } from '../domain/library-entry.js'

/** An entry as a user sees it: who added it is never told, only that it is theirs, and a name typed by another user only once an admin approved it (I-206). */
const sourceOf = (userId: string, entry: LibraryEntry): LibrarySource => {
  const { id, kind, address, tags, feedState, addedBy, visibility } = entry
  return {
    id,
    kind,
    address,
    name: shownNameOf(entry, userId),
    ...(tags && { tags: { ...tags, topics: [...tags.topics] } }),
    dead: feedState === FEED_STATE.Dead,
    ...(addedBy === userId && { own: visibility })
  }
}

/** The HTTP error of a source that was not added or taken. */
function refusalOf(failure: BotLibraryFailure): Error {
  if (typeof failure === 'object') return new ForbiddenException('The plan allows no such bot')
  if (failure === BOT_LIBRARY_FAILURE.BadAddress) {
    return new UnprocessableEntityException({
      code: API_ERROR_CODE.SourceAddress,
      message: 'A feed address must be an HTTPS URL, and a site a domain name'
    })
  }
  if (failure === BOT_LIBRARY_FAILURE.SiteTaken) {
    return new UnprocessableEntityException({
      code: API_ERROR_CODE.FeedSiteTaken,
      message: 'The bot reads a feed of this site already'
    })
  }
  if (failure === BOT_LIBRARY_FAILURE.StaleVersion) {
    return new ConflictException('The bot was saved meanwhile; read it again before saving')
  }
  if (failure === BOT_LIBRARY_FAILURE.DraftStale) {
    return new ConflictException({
      code: API_ERROR_CODE.DraftStale,
      message: 'The draft was saved, published or discarded meanwhile; read it again'
    })
  }
  if (failure === BOT_LIBRARY_FAILURE.InsecureFeed) {
    return new BadRequestException({
      code: API_ERROR_CODE.FeedNotHttps,
      message: 'A feed address must start with https://'
    })
  }
  return new NotFoundException('No such bot or source')
}

function listOf(result: Result<BotSource[], BotLibraryFailure>): BotSourceList {
  if (!result.ok) throw refusalOf(result.error)
  return { sources: result.value }
}

/** The library as the cabinet reads it, and the choice of a bot's sources (the routes `listLibrary` to `removeBotSource`). */
/**
 * A source made shared again is the owner's to decide: its address was kept from the public and may hold a key, and an editor may keep one private but never
 * publish one (task 22.1).
 */
function unmarkedByOwner(owner: BotHolding, body: MarkBotSource): MarkBotSource {
  if (owner.botAccess !== undefined && !body.private) {
    throw new ForbiddenException({
      code: API_ERROR_CODE.BotAccessMissing,
      message: 'Only the owner of the bot makes a private source shared'
    })
  }
  return body
}

@Controller()
@UseGuards(SignedIn)
export class LibraryController {
  constructor(@Inject(BOT_LIBRARY) private readonly library: BotLibrary) {}

  @Get('library')
  catalog(@CurrentUser() user: User): Answer<Library> {
    return this.library
      .catalog(user.id)
      .then((entries) => ({ sources: entries.map((entry) => sourceOf(user.id, entry)) }))
  }

  @Get('bots/:botId/sources/automatic')
  @BotNeeds(BOT_NEED.View)
  async automatic(@BotHolder() owner: BotHolding, @Param('botId') botId: string): Promise<AutomaticSources> {
    const changes = await this.library.automaticSourcesOf(owner, botId)
    if (changes === null) throw new NotFoundException('No such bot')
    return changes
  }

  @Get('bots/:botId/sources')
  @BotNeeds(BOT_NEED.View)
  list(@BotHolder() owner: BotHolding, @Param('botId') botId: string): Answer<BotSourceList> {
    return this.library.sourcesOf(owner, botId).then(listOf)
  }

  @Post('bots/:botId/sources')
  @BotNeeds(BOT_NEED.Edit)
  @HttpCode(200)
  add(
    @BotHolder() owner: BotHolding,
    @Param('botId') botId: string,
    @Body(new ZodValidationPipe(addBotSourceSchema)) body: AddBotSource
  ): Answer<BotSourceList> {
    return this.library.add(owner, botId, body).then(listOf)
  }

  @Post('bots/:botId/sources/removals')
  @BotNeeds(BOT_NEED.Edit)
  @HttpCode(200)
  remove(
    @BotHolder() owner: BotHolding,
    @Param('botId') botId: string,
    @Body(new ZodValidationPipe(removeBotSourceSchema)) body: RemoveBotSource
  ): Answer<BotSourceList> {
    return this.library.remove(owner, botId, body).then(listOf)
  }

  @Post('bots/:botId/sources/marks')
  @BotNeeds(BOT_NEED.Edit)
  @HttpCode(200)
  mark(
    @BotHolder() owner: BotHolding,
    @Param('botId') botId: string,
    @Body(new ZodValidationPipe(markBotSourceSchema)) body: MarkBotSource
  ): Answer<BotSourceList> {
    return this.library.mark(owner, botId, unmarkedByOwner(owner, body), false).then(listOf)
  }

  @Post('bots/:botId/draft/sources/marks')
  @BotNeeds(BOT_NEED.Edit)
  @HttpCode(200)
  markInDraft(
    @BotHolder() owner: BotHolding,
    @Param('botId') botId: string,
    @Body(new ZodValidationPipe(markBotSourceSchema)) body: MarkBotSource
  ): Answer<BotSourceList> {
    return this.library.mark(owner, botId, unmarkedByOwner(owner, body), true).then(listOf)
  }

  @Get('bots/:botId/draft/sources')
  @BotNeeds(BOT_NEED.Edit)
  listInDraft(@BotHolder() owner: BotHolding, @Param('botId') botId: string): Answer<BotSourceList> {
    return this.library.sourcesOf(owner, botId, true).then(listOf)
  }

  @Post('bots/:botId/draft/sources')
  @BotNeeds(BOT_NEED.Edit)
  @HttpCode(200)
  addToDraft(
    @BotHolder() owner: BotHolding,
    @Param('botId') botId: string,
    @Body(new ZodValidationPipe(addBotSourceSchema)) body: AddBotSource
  ): Answer<BotSourceList> {
    return this.library.add(owner, botId, body, true).then(listOf)
  }

  @Post('bots/:botId/draft/sources/removals')
  @BotNeeds(BOT_NEED.Edit)
  @HttpCode(200)
  removeFromDraft(
    @BotHolder() owner: BotHolding,
    @Param('botId') botId: string,
    @Body(new ZodValidationPipe(removeBotSourceSchema)) body: RemoveBotSource
  ): Answer<BotSourceList> {
    return this.library.remove(owner, botId, body, true).then(listOf)
  }
}
