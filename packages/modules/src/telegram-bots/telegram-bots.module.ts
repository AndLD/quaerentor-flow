import { randomUUID } from 'node:crypto'
import { Global, Module } from '@nestjs/common'
import type { Clock, Logger, SecretCipher, SecretEncrypter } from '@quaerentor/kernel'
import { AccountsModule } from '../accounts/index.js'
import { BOT_GIFTS, type BotGifting, MANAGER_NOTICES, type ManagerNoticing } from '../bot-access/index.js'
import {
  BOT_SECRETS,
  type BotSecrets,
  BOTS,
  type Bots,
  BotsModule,
  BotsRunnerModule,
  createChannelHolders,
  createTokenCopies,
  DESTINATION_TOKENS,
  type DestinationTokens
} from '../bots/index.js'
import type { Database } from '../database/index.js'
import {
  CLOCK,
  DATABASE,
  LOGGER,
  MANAGED_BOT_LISTENER,
  SECRET_CIPHER,
  SECRET_ENCRYPTER,
  SERVICE_BOT_NAME,
  SERVICE_BOT_SETTINGS,
  type ServiceBotSettings,
  TELEGRAM_API_URL
} from '../nest/index.js'
import { createChatRepository, serviceBotDownOf } from '../service-bot/index.js'
import { CHANNEL_CONNECTIONS, ChannelConnections } from './application/channel-connections.js'
import { ConnectChannel } from './application/connect-channel.js'
import { ManagedBots } from './application/managed-bots.js'
import { USER_TELEGRAM_BOTS, UserTelegramBotsOfUser } from './application/user-telegram-bots.js'
import { WatchConnections } from './application/watch-connections.js'
import { HttpTelegramBotsApi } from './infrastructure/http-telegram-bots-api.js'
import { PrismaConnectionRepository } from './infrastructure/prisma-connection-repository.js'
import { PrismaUserBotRepository } from './infrastructure/prisma-user-bot-repository.js'
import { BotTelegramBotsController, ChannelConnectionsController } from './interfaces/channel-connections.controller.js'
import { CONNECTION_WATCH, ConnectionsWatcher } from './interfaces/connections.watcher.js'
import { TelegramBotsController } from './interfaces/telegram-bots.controller.js'

/** The API's part: the user's Telegram bots and the starting of a connecting; it holds no service token and opens no record. */
@Module({
  imports: [AccountsModule, BotsModule],
  controllers: [TelegramBotsController, ChannelConnectionsController, BotTelegramBotsController],
  providers: [
    {
      provide: USER_TELEGRAM_BOTS,
      useFactory: (
        database: Database,
        encrypter: SecretEncrypter | null,
        telegram: string,
        serviceBot: string,
        clock: Clock
      ) =>
        new UserTelegramBotsOfUser(
          new PrismaUserBotRepository(database),
          createChatRepository(database),
          new HttpTelegramBotsApi(telegram),
          encrypter,
          serviceBot,
          serviceBotDownOf(database),
          clock,
          randomUUID,
          encrypter && createTokenCopies(database, encrypter)
        ),
      inject: [DATABASE, SECRET_ENCRYPTER, TELEGRAM_API_URL, SERVICE_BOT_NAME, CLOCK]
    },
    {
      provide: CHANNEL_CONNECTIONS,
      useFactory: (bots: Bots, database: Database, clock: Clock) =>
        new ChannelConnections(
          bots,
          new PrismaUserBotRepository(database),
          new PrismaConnectionRepository(database),
          createChatRepository(database),
          clock,
          async (botId) =>
            (
              await database.botSecret.findMany({
                where: { botId, telegramBotId: { not: null } },
                select: { telegramBotId: true }
              })
            ).flatMap(({ telegramBotId }) => (telegramBotId === null ? [] : [telegramBotId]))
        ),
      inject: [BOTS, DATABASE, CLOCK]
    }
  ]
})
export class TelegramBotsModule {}

/** The managed bots of a runner, from its settings. */
const managedBotsOf = (
  database: Database,
  secrets: BotSecrets,
  cipher: SecretCipher,
  settings: ServiceBotSettings,
  clock: Clock,
  log: Logger
): ManagedBots =>
  new ManagedBots(
    new PrismaUserBotRepository(database),
    createChatRepository(database),
    secrets,
    new HttpTelegramBotsApi(settings.apiUrl),
    cipher,
    settings.token,
    clock,
    randomUUID,
    log
  )

/**
 * The runner's part: the managed bots that the service's bot hears of, and the waits for channels, served by the one runner that polls.
 * It is global so that the service bot's poller, which asks for the listener, finds it.
 */
@Global()
@Module({
  imports: [BotsRunnerModule],
  providers: [
    {
      provide: MANAGED_BOT_LISTENER,
      useFactory: managedBotsOf,
      inject: [DATABASE, BOT_SECRETS, SECRET_CIPHER, SERVICE_BOT_SETTINGS, CLOCK, LOGGER]
    },
    {
      provide: CONNECTION_WATCH,
      useFactory: (
        database: Database,
        bots: Bots,
        tokens: DestinationTokens,
        cipher: SecretCipher,
        settings: ServiceBotSettings,
        clock: Clock,
        log: Logger,
        notices: ManagerNoticing,
        gifts: BotGifting
      ) => {
        if (!settings.polls) return null
        const api = new HttpTelegramBotsApi(settings.apiUrl)
        const connections = new PrismaConnectionRepository(database)
        const userBots = new PrismaUserBotRepository(database)
        const connect = new ConnectChannel(
          connections,
          bots,
          tokens,
          createChannelHolders(database),
          api,
          log,
          userBots,
          notices,
          gifts
        )
        const chats = createChatRepository(database)
        return new WatchConnections(connections, userBots, chats, connect, api, cipher, clock, log)
      },
      inject: [
        DATABASE,
        BOTS,
        DESTINATION_TOKENS,
        SECRET_CIPHER,
        SERVICE_BOT_SETTINGS,
        CLOCK,
        LOGGER,
        MANAGER_NOTICES,
        BOT_GIFTS
      ]
    },
    ConnectionsWatcher
  ],
  exports: [MANAGED_BOT_LISTENER]
})
export class TelegramBotsRunnerModule {}
