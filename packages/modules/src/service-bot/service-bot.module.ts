import { setTimeout as sleep } from 'node:timers/promises'
import { Module } from '@nestjs/common'
import { type Clock, type JobQueue, type Logger, NOTIFICATION_CHANNEL, NOTIFICATION_KIND } from '@quaerentor/kernel'
import { AccountsModule } from '../accounts/index.js'
import type { Database } from '../database/index.js'
import {
  CLOCK,
  DATABASE,
  JOB_QUEUE,
  LOGGER,
  MANAGED_BOT_LISTENER,
  SERVICE_BOT_NAME,
  SERVICE_BOT_SETTINGS,
  type ServiceBotSettings
} from '../nest/index.js'
import { createNotificationChoices } from '../notifications/index.js'
import {
  descriptionText,
  PrismaReaderRepository,
  READER_LANGUAGES,
  ReaderChat,
  readerLanguageOf
} from '../readers/index.js'
import { AnswerUpdates } from './application/answer-updates.js'
import { DescribeBot } from './application/describe-bot.js'
import type { ManagedBotListener } from './application/managed-bot-listener.js'
import { PollUpdates } from './application/poll-updates.js'
import { REMIND_SETUP, RemindSetup } from './application/remind-setup.js'
import { REPLY_LANGUAGES, replyLanguageOf } from './domain/incoming.js'
import { TELL_IN_CHAT, TellInChat } from './application/tell-in-chat.js'
import { TELEGRAM_CHATS, TelegramChats } from './application/telegram-chats.js'
import { HttpBotApi } from './infrastructure/http-bot-api.js'
import { PrismaChatRepository } from './infrastructure/prisma-chat-repository.js'
import { PrismaReminderRepository } from './infrastructure/prisma-reminder-repository.js'
import { ChatNoticesConsumer } from './interfaces/chat-notices.consumer.js'
import { RemindersConsumer } from './interfaces/reminders.consumer.js'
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
        new TelegramChats(new PrismaChatRepository(database, clock), botName, clock),
      inject: [DATABASE, SERVICE_BOT_NAME, CLOCK]
    }
  ]
})
export class ServiceBotModule {}

/** A wait that ends early when the runner stops. */
const pause = (ms: number, signal: AbortSignal): Promise<void> =>
  sleep(ms, undefined, { signal }).catch(() => undefined)

/** The runner's part: the long polling of the service's bot, and its reminders, where the runner has its token. */
@Module({
  providers: [
    {
      provide: UPDATES,
      useFactory: (
        database: Database,
        settings: ServiceBotSettings,
        clock: Clock,
        log: Logger,
        managed: ManagedBotListener | null
      ) => {
        if (settings.token === '' || !settings.polls) return null
        const api = new HttpBotApi(settings.apiUrl, settings.token)
        const chats = new PrismaChatRepository(database, clock)
        const readers = new ReaderChat(
          new PrismaReaderRepository(database),
          { contact: settings.contact, siteUrl: settings.siteUrl },
          clock,
          log
        )
        const answers = new AnswerUpdates(chats, api, clock, settings.siteUrl, log, managed, readers)
        const description = new DescribeBot(api, READER_LANGUAGES, (language) =>
          descriptionText(readerLanguageOf(language), settings.siteUrl)
        )
        return new PollUpdates(api, answers, log, pause, () => description.run())
      },
      inject: [DATABASE, SERVICE_BOT_SETTINGS, CLOCK, LOGGER, { token: MANAGED_BOT_LISTENER, optional: true }]
    },
    UpdatesPoller,
    {
      provide: REMIND_SETUP,
      useFactory: (
        database: Database,
        settings: ServiceBotSettings,
        queue: JobQueue,
        clock: Clock,
        log: Logger
      ): RemindSetup | null => {
        if (settings.token === '') return null
        const choices = createNotificationChoices(database, clock)
        return new RemindSetup(
          new PrismaReminderRepository(database),
          new PrismaChatRepository(database),
          new HttpBotApi(settings.apiUrl, settings.token),
          (userIds) => choices.whoWants(userIds, NOTIFICATION_KIND.SetupReminder, NOTIFICATION_CHANNEL.Telegram),
          queue,
          clock,
          settings.siteUrl,
          log
        )
      },
      inject: [DATABASE, SERVICE_BOT_SETTINGS, JOB_QUEUE, CLOCK, LOGGER]
    },
    {
      provide: TELL_IN_CHAT,
      useFactory: (database: Database, settings: ServiceBotSettings, clock: Clock, log: Logger): TellInChat | null => {
        if (settings.token === '') return null
        const choices = createNotificationChoices(database, clock)
        return new TellInChat(
          new PrismaChatRepository(database),
          new HttpBotApi(settings.apiUrl, settings.token),
          (userIds, kind) => choices.whoWants(userIds, kind, NOTIFICATION_CHANNEL.Telegram),
          async (userId) => {
            const user = await database.user.findUnique({
              where: { id: userId },
              select: { language: true, timeZone: true }
            })
            return user && { language: replyLanguageOf(user.language, REPLY_LANGUAGES), timeZone: user.timeZone }
          },
          settings.siteUrl,
          log
        )
      },
      inject: [DATABASE, SERVICE_BOT_SETTINGS, CLOCK, LOGGER]
    },
    RemindersConsumer,
    ChatNoticesConsumer
  ]
})
export class ServiceBotRunnerModule {}
