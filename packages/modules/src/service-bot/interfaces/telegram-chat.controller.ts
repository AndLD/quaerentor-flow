import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  NotFoundException,
  Post,
  ServiceUnavailableException,
  UseGuards
} from '@nestjs/common'
import {
  type NewTelegramLink,
  newTelegramLinkSchema,
  type TelegramChat,
  type TelegramLink
} from '@quaerentor/contracts'
import { CurrentUser, SignedIn, type User } from '../../accounts/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { TELEGRAM_CHATS, type TelegramChats } from '../application/telegram-chats.js'

/** The signed-in user's private chat with the service's Telegram bot (the routes `getTelegramChat` to `leaveTelegramChat`). */
@Controller('account/telegram')
@UseGuards(SignedIn)
export class TelegramChatController {
  constructor(@Inject(TELEGRAM_CHATS) private readonly chats: TelegramChats) {}

  @Get()
  of(@CurrentUser() user: User): Answer<TelegramChat> {
    return this.chats.of(user.id)
  }

  @Post('link')
  link(
    @CurrentUser() user: User,
    @Body(new ZodValidationPipe(newTelegramLinkSchema)) body: NewTelegramLink
  ): Answer<TelegramLink> {
    return this.chats.link(user.id, body.move === true).then((link) => {
      if (link === null) throw new ServiceUnavailableException('The service has no Telegram bot')
      return link
    })
  }

  @Delete()
  leave(@CurrentUser() user: User): Answer<{ deleted: true }> {
    return this.chats.leave(user.id).then((left) => {
      if (!left) throw new NotFoundException('No chat is joined')
      return { deleted: true as const }
    })
  }
}
