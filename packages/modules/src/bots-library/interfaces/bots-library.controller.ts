import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Header,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  Post,
  Put,
  UnprocessableEntityException,
  UseGuards
} from '@nestjs/common'
import {
  API_ERROR_CODE,
  type BotProfile,
  type LibraryPage,
  type LibrarySearch,
  librarySearchSchema,
  type PublicBot,
  PUBLISH_BLOCK,
  type UpdateBotProfile,
  updateBotProfileSchema
} from '@quaerentor/contracts'
import type { Result } from '@quaerentor/kernel'
import { CurrentUser, SignedIn, type User } from '../../accounts/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { LIBRARY_LIST, type LibraryList } from '../application/library-list.js'
import { BOTS_LIBRARY, type BotsLibrary, PROFILE_FAILURE, type ProfileFailure } from '../application/bots-library.js'

const REFUSAL_MESSAGE = {
  [PUBLISH_BLOCK.BotBlocked]: 'An admin blocked this bot, so it cannot be published',
  [PUBLISH_BLOCK.UserMayNotPublish]: 'An admin took the right to publish bots from this account',
  [PUBLISH_BLOCK.AccountNotActive]: 'This account cannot publish bots now',
  [PUBLISH_BLOCK.AuthorUnnamed]: 'Set a name in the profile, or publish the bot anonymously'
} as const

/** The HTTP error of a change of the profile that did not happen. */
function profileRefusal(failure: ProfileFailure): Error {
  if (failure === PROFILE_FAILURE.NotFound) return new NotFoundException('No such bot')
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

const profileOf = (result: Result<BotProfile, ProfileFailure>): BotProfile => {
  if (result.ok) return result.value
  throw profileRefusal(result.error)
}

/** The public profile of the signed-in user's bots (the routes `getBotProfile` and `updateBotProfile` of the contracts). */
@Controller('bots')
@UseGuards(SignedIn)
export class BotProfileController {
  constructor(@Inject(BOTS_LIBRARY) private readonly library: BotsLibrary) {}

  @Get(':botId/profile')
  read(@CurrentUser() user: User, @Param('botId') botId: string): Answer<BotProfile> {
    return this.library.profileOf(user.id, botId).then(profileOf)
  }

  @Put(':botId/profile')
  update(
    @CurrentUser() user: User,
    @Param('botId') botId: string,
    @Body(new ZodValidationPipe(updateBotProfileSchema)) body: UpdateBotProfile
  ): Answer<BotProfile> {
    return this.library.update(user.id, botId, body).then(profileOf)
  }
}

/** The bots library as everyone reads it, open to everyone and never cached, so that a block of an admin works at once (the route `getPublicBot`). */
@Controller('bots-library/bots')
export class PublicBotsController {
  constructor(@Inject(BOTS_LIBRARY) private readonly library: BotsLibrary) {}

  @Get(':botId')
  @Header('Cache-Control', 'no-store')
  read(@Param('botId') botId: string): Answer<PublicBot> {
    return this.library.publicBot(botId).then((bot) => {
      if (bot === null) throw new NotFoundException('No such bot')
      return bot
    })
  }
}

/** The list of the bots library as everyone reads it, open to everyone and never cached (the route `searchPublicBots`). */
@Controller('bots-library')
export class PublicLibraryController {
  constructor(@Inject(LIBRARY_LIST) private readonly list: LibraryList) {}

  @Post('search')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  search(@Body(new ZodValidationPipe(librarySearchSchema)) search: LibrarySearch): Answer<LibraryPage> {
    return this.list.search(search)
  }
}
