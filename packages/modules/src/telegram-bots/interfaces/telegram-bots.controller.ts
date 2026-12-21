import {
  Body,
  ConflictException,
  Controller,
  Get,
  Inject,
  Post,
  ServiceUnavailableException,
  UnprocessableEntityException,
  UseGuards
} from '@nestjs/common'
import {
  type AddTelegramBot,
  addTelegramBotSchema,
  API_ERROR_CODE,
  type UserTelegramBot,
  type UserTelegramBots
} from '@quaerentor/contracts'
import { CurrentUser, SignedIn, type User } from '../../accounts/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import {
  USER_BOT_FAILURE,
  USER_TELEGRAM_BOTS,
  type UserBotFailure,
  type UserTelegramBotsOfUser
} from '../application/user-telegram-bots.js'

/** The HTTP error of a token that was not kept. */
function refusalOf(failure: UserBotFailure): Error {
  if (failure === USER_BOT_FAILURE.NotConfigured)
    return new ServiceUnavailableException('The secrets cannot be kept now')
  if (failure === USER_BOT_FAILURE.Unavailable) {
    return new ServiceUnavailableException({
      code: API_ERROR_CODE.TelegramUnavailable,
      message: 'Telegram does not answer now'
    })
  }
  if (failure === USER_BOT_FAILURE.Limit) {
    return new ConflictException({
      code: API_ERROR_CODE.TelegramBotLimit,
      message: 'The service keeps no more Telegram bots for you'
    })
  }
  return new UnprocessableEntityException({
    code: API_ERROR_CODE.SecretRefused,
    message: 'Telegram refused the token'
  })
}

/** The signed-in user's own Telegram bots (the routes `listTelegramBots` and `addTelegramBot`). */
@Controller('account/telegram-bots')
@UseGuards(SignedIn)
export class TelegramBotsController {
  constructor(@Inject(USER_TELEGRAM_BOTS) private readonly bots: UserTelegramBotsOfUser) {}

  @Get()
  list(@CurrentUser() user: User): Answer<UserTelegramBots> {
    return this.bots.list(user.id)
  }

  @Post()
  add(
    @CurrentUser() user: User,
    @Body(new ZodValidationPipe(addTelegramBotSchema)) { token }: AddTelegramBot
  ): Answer<UserTelegramBot> {
    return this.bots.add(user.id, token).then((result) => {
      if (!result.ok) throw refusalOf(result.error)
      return result.value
    })
  }
}
