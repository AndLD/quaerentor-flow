import { BOT_NEED, BotHolder, BotNeeds, type BotHolding } from '../../bot-access/index.js'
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
  newChannelConnectionSchema,
  type BotTelegramBots
} from '@quaerentor/contracts'
import type { Result } from '@quaerentor/kernel'
import { SignedIn } from '../../accounts/index.js'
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

/** The connecting of a channel to a bot (the routes `getChannelConnection` to `cancelChannelConnection`): the owner's, and a manager's, with their own Telegram account. */
@Controller('bots/:botId/channel-connection')
@UseGuards(SignedIn)
export class ChannelConnectionsController {
  constructor(@Inject(CHANNEL_CONNECTIONS) private readonly connections: ChannelConnections) {}

  @Get()
  @BotNeeds(BOT_NEED.Manage)
  of(@BotHolder() owner: BotHolding, @Param('botId') botId: string): Answer<ChannelConnectionAnswer> {
    return this.connections.of(owner, botId).then(unwrap)
  }

  @Post()
  @BotNeeds(BOT_NEED.Manage)
  @HttpCode(200)
  start(
    @BotHolder() owner: BotHolding,
    @Param('botId') botId: string,
    @Body(new ZodValidationPipe(newChannelConnectionSchema)) { telegramBotId }: NewChannelConnection
  ): Answer<ChannelConnectionAnswer> {
    return this.connections.start(owner, botId, telegramBotId).then(unwrap)
  }

  @Post('confirm')
  @BotNeeds(BOT_NEED.Manage)
  @HttpCode(200)
  confirm(@BotHolder() owner: BotHolding, @Param('botId') botId: string): Answer<ChannelConnectionAnswer> {
    return this.connections.confirm(owner, botId).then(unwrap)
  }

  @Delete()
  @BotNeeds(BOT_NEED.Manage)
  cancel(@BotHolder() owner: BotHolding, @Param('botId') botId: string): Answer<{ deleted: true }> {
    return this.connections.cancel(owner, botId).then((cancelled) => {
      if (!cancelled) throw new NotFoundException('No channel is being connected')
      return { deleted: true as const }
    })
  }
}

/** The owner's Telegram bots that a bot uses: what a manager may connect a channel with besides their own (task I-233). */
@Controller('bots/:botId/telegram-bots')
@UseGuards(SignedIn)
export class BotTelegramBotsController {
  constructor(@Inject(CHANNEL_CONNECTIONS) private readonly connections: ChannelConnections) {}

  @Get()
  @BotNeeds(BOT_NEED.Manage)
  used(@BotHolder() owner: BotHolding, @Param('botId') botId: string): Answer<BotTelegramBots> {
    return this.connections.usedOf(owner, botId).then((result) => ({ bots: unwrap(result) }))
  }
}
