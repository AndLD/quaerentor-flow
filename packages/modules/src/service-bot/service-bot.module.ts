import { setTimeout as sleep } from 'node:timers/promises'
import { Module } from '@nestjs/common'
import type { Clock, Logger } from '@quaerentor/kernel'
import { AccountsModule } from '../accounts/index.js'
import type { Database } from '../database/index.js'
import {
  CLOCK,
  DATABASE,
  LOGGER,
  SERVICE_BOT_NAME,
  SERVICE_BOT_SETTINGS,
  type ServiceBotSettings
} from '../nest/index.js'
import { AnswerUpdates } from './application/answer-updates.js'
import { PollUpdates } from './application/poll-updates.js'
import { TELEGRAM_CHATS, TelegramChats } from './application/telegram-chats.js'
import { HttpBotApi } from './infrastructure/http-bot-api.js'
import { PrismaChatRepository } from './infrastructure/prisma-chat-repository.js'
import { TelegramChatController } from './interfaces/telegram-chat.controller.js'
import { UPDATES, UpdatesPoller } from './interfaces/updates.poller.js'

/** The API's part: the joining and leaving of a user's private chat. */
@Module({
  imports: [AccountsModule],
  controllers: [TelegramChatController],
  providers: [
    {
      provide: TELEGRAM_CHATS,
      useFactory: (database: Database, botName: string, clock: Clock) =>
        new TelegramChats(new PrismaChatRepository(database), botName, clock),
      inject: [DATABASE, SERVICE_BOT_NAME, CLOCK]
    }
  ]
})
export class ServiceBotModule {}

/** A wait that ends early when the runner stops. */
const pause = (ms: number, signal: AbortSignal): Promise<void> =>
  sleep(ms, undefined, { signal }).catch(() => undefined)

/** The runner's part: the long polling of the service's bot, where the runner has its token and polls. */
@Module({
  providers: [
    {
      provide: UPDATES,
      useFactory: (database: Database, settings: ServiceBotSettings, clock: Clock, log: Logger) => {
        if (settings.token === '' || !settings.polls) return null
        const api = new HttpBotApi(settings.apiUrl, settings.token)
        const answers = new AnswerUpdates(new PrismaChatRepository(database), api, clock, settings.siteUrl, log)
        return new PollUpdates(api, answers, log, pause)
      },
      inject: [DATABASE, SERVICE_BOT_SETTINGS, CLOCK, LOGGER]
    },
    UpdatesPoller
  ]
})
export class ServiceBotRunnerModule {}
