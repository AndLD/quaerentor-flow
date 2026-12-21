import {
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  Post,
  UseGuards
} from '@nestjs/common'
import {
  API_ERROR_CODE,
  type ChannelConnectionAnswer,
  type NewChannelConnection,
  newChannelConnectionSchema
} from '@quaerentor/contracts'
import type { Result } from '@quaerentor/kernel'
import { CurrentUser, SignedIn, type User } from '../../accounts/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import {
  CHANNEL_CONNECTIONS,
  type ChannelConnections,
  CONNECT_FAILURE,
  type ConnectFailure
} from '../application/channel-connections.js'

/** The answer of a use case, or the HTTP error of its failure. */
function unwrap<Value>(result: Result<Value, ConnectFailure>): Value {
  if (result.ok) return result.value
  if (result.error === CONNECT_FAILURE.NotJoined) {
    throw new ConflictException({
      code: API_ERROR_CODE.TelegramNotJoined,
      message: "Join your Telegram account to the service's bot first"
    })
  }
  throw new NotFoundException('No such bot, Telegram bot or channel to confirm')
}

/** The connecting of a channel to a bot (the routes `getChannelConnection` to `cancelChannelConnection`). */
@Controller('bots/:botId/channel-connection')
@UseGuards(SignedIn)
export class ChannelConnectionsController {
  constructor(@Inject(CHANNEL_CONNECTIONS) private readonly connections: ChannelConnections) {}

  @Get()
  of(@CurrentUser() user: User, @Param('botId') botId: string): Answer<ChannelConnectionAnswer> {
    return this.connections.of(user, botId).then(unwrap)
  }

  @Post()
  @HttpCode(200)
  start(
    @CurrentUser() user: User,
    @Param('botId') botId: string,
    @Body(new ZodValidationPipe(newChannelConnectionSchema)) { telegramBotId }: NewChannelConnection
  ): Answer<ChannelConnectionAnswer> {
    return this.connections.start(user, botId, telegramBotId).then(unwrap)
  }

  @Post('confirm')
  @HttpCode(200)
  confirm(@CurrentUser() user: User, @Param('botId') botId: string): Answer<ChannelConnectionAnswer> {
    return this.connections.confirm(user, botId).then(unwrap)
  }

  @Delete()
  cancel(@CurrentUser() user: User, @Param('botId') botId: string): Answer<{ deleted: true }> {
    return this.connections.cancel(user, botId).then((cancelled) => {
      if (!cancelled) throw new NotFoundException('No channel is being connected')
      return { deleted: true as const }
    })
  }
}
