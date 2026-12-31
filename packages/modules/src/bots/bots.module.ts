import { randomUUID } from 'node:crypto'
import { Module } from '@nestjs/common'
import { APP_GUARD } from '@nestjs/core'
import { BOT_HISTORY_FOR_USERS } from '@quaerentor/contracts'
import type { Clock, JobQueue, Logger, Notifier, ReaderFeed, SecretCipher, SecretEncrypter } from '@quaerentor/kernel'
import { AccountsModule } from '../accounts/index.js'
import { BotImagesModule } from '../bot-images/index.js'
import { PlansModule, PlansRunnerModule, USER_LIMITS, type UserLimits } from '../plans/index.js'
import type { Database } from '../database/index.js'
import {
  CLOCK,
  DATABASE,
  JOB_QUEUE,
  LOGGER,
  NOTIFIER,
  SECRET_CIPHER,
  SECRET_ENCRYPTER,
  TELEGRAM_API_URL
} from '../nest/index.js'
import { READER_FEED, readerFeedProvider } from '../readers/index.js'
import { storedNewBotSearch, storedSchedule, storedStarterSet } from '../service-defaults/index.js'
import { BotSchedules } from './application/bot-schedules.js'
import { BOT_SECRETS, BotSecrets } from './application/bot-secrets.js'
import { BOT_DRAFTS, BotDrafts } from './application/bot-drafts.js'
import { BOT_GUESTS, BotGuests } from './application/bot-guests.js'
import { BOT_HISTORY, BotHistory } from './application/bot-history.js'
import { BOTS, Bots } from './application/bots.js'
import { type SettingsReadings, WatchedSettings } from './application/settings-readings.js'
import { DESTINATION_TOKENS, DestinationTokens } from './application/destination-tokens.js'
import { REQUEST_SECRETS, RequestSecrets } from './application/request-secrets.js'
import { PrismaBotGuestRepository } from './infrastructure/prisma-bot-guest-repository.js'
import { PrismaBotDraftRepository } from './infrastructure/prisma-bot-draft-repository.js'
import { PrismaBotHistoryStore } from './infrastructure/prisma-bot-history-store.js'
import { PrismaBotRepository } from './infrastructure/prisma-bot-repository.js'
import { PrismaDestinationTokenRepository } from './infrastructure/prisma-destination-token-repository.js'
import { PrismaRequestSecretRepository } from './infrastructure/prisma-request-secret-repository.js'
import { TelegramChannelCheck } from './infrastructure/telegram-channel-check.js'
import { BotAccessGuard } from './interfaces/bot-access.guard.js'
import { BotDraftsController } from './interfaces/bot-drafts.controller.js'
import { BOT_HISTORY_FOR_USERS_OPEN, BotHistoryController } from './interfaces/bot-history.controller.js'
import { BotsController } from './interfaces/bots.controller.js'

/** What reading the stored settings of the bots finds is logged and told to the admins (I-179): the one reader of both processes. */
const SETTINGS_READINGS = Symbol('SettingsReadings')

const settingsReadingsProvider = {
  provide: SETTINGS_READINGS,
  useFactory: (log: Logger, notifier: Notifier): SettingsReadings => new WatchedSettings(log, notifier),
  inject: [LOGGER, NOTIFIER]
}

/** The facade of the bots, which both processes take. */
const botsProvider = {
  provide: BOTS,
  useFactory: (
    database: Database,
    queue: JobQueue,
    clock: Clock,
    limits: UserLimits,
    readings: SettingsReadings,
    readers: ReaderFeed
  ): Bots =>
    new Bots(
      new PrismaBotRepository(database, readings),
      new BotSchedules(queue),
      clock,
      randomUUID,
      limits,
      storedSchedule(database),
      readers,
      storedNewBotSearch(database),
      storedStarterSet(database)
    ),
  inject: [DATABASE, JOB_QUEUE, CLOCK, USER_LIMITS, SETTINGS_READINGS, READER_FEED]
}

/** The API's part of the bots: their routes, and their tokens encrypted with the public key only. */
@Module({
  imports: [AccountsModule, BotImagesModule, PlansModule],
  controllers: [BotsController, BotDraftsController, BotHistoryController],
  providers: [
    settingsReadingsProvider,
    readerFeedProvider,
    botsProvider,
    {
      provide: BOT_GUESTS,
      useFactory: (database: Database, clock: Clock): BotGuests =>
        new BotGuests(new PrismaBotGuestRepository(database), () => clock.now()),
      inject: [DATABASE, CLOCK]
    },
    // Every route of a bot names what it needs of the one who calls it, and this guard reads their access at each request (task 22.1)
    { provide: APP_GUARD, useClass: BotAccessGuard },
    { provide: BOT_HISTORY_FOR_USERS_OPEN, useValue: BOT_HISTORY_FOR_USERS },
    {
      provide: BOT_HISTORY,
      useFactory: (database: Database): BotHistory => new BotHistory(new PrismaBotHistoryStore(database)),
      inject: [DATABASE]
    },
    {
      provide: BOT_DRAFTS,
      useFactory: (bots: Bots, database: Database, clock: Clock, readings: SettingsReadings) =>
        new BotDrafts(
          new PrismaBotRepository(database, readings),
          new PrismaBotDraftRepository(database, readings),
          bots,
          clock
        ),
      inject: [BOTS, DATABASE, CLOCK, SETTINGS_READINGS]
    },
    {
      provide: DESTINATION_TOKENS,
      useFactory: (bots: Bots, database: Database, encrypter: SecretEncrypter | null, telegram: string, clock: Clock) =>
        new DestinationTokens(
          bots,
          new PrismaDestinationTokenRepository(database),
          encrypter,
          new TelegramChannelCheck(telegram),
          clock
        ),
      inject: [BOTS, DATABASE, SECRET_ENCRYPTER, TELEGRAM_API_URL, CLOCK]
    },
    {
      provide: REQUEST_SECRETS,
      useFactory: (
        bots: Bots,
        database: Database,
        encrypter: SecretEncrypter | null,
        clock: Clock,
        readings: SettingsReadings
      ) =>
        new RequestSecrets(
          bots,
          new PrismaRequestSecretRepository(database),
          encrypter,
          clock,
          new PrismaBotDraftRepository(database, readings)
        ),
      inject: [BOTS, DATABASE, SECRET_ENCRYPTER, CLOCK, SETTINGS_READINGS]
    }
  ],
  exports: [BOTS, BOT_DRAFTS, BOT_GUESTS, BOT_HISTORY, REQUEST_SECRETS]
})
export class BotsModule {}

/** The runner's part of the bots: the facade (the snapshot a run took, the pause after failures) and the tokens, opened with the private keys. */
@Module({
  imports: [PlansRunnerModule],
  providers: [
    settingsReadingsProvider,
    readerFeedProvider,
    botsProvider,
    {
      provide: BOT_SECRETS,
      useFactory: (database: Database, cipher: SecretCipher) =>
        new BotSecrets(
          new PrismaDestinationTokenRepository(database),
          new PrismaRequestSecretRepository(database),
          cipher
        ),
      inject: [DATABASE, SECRET_CIPHER]
    },
    {
      // The runner connects a channel by a user's Telegram bot (21.10): it encrypts with the public half of its keys
      provide: DESTINATION_TOKENS,
      useFactory: (bots: Bots, database: Database, cipher: SecretCipher, telegram: string, clock: Clock) =>
        new DestinationTokens(
          bots,
          new PrismaDestinationTokenRepository(database),
          cipher,
          new TelegramChannelCheck(telegram),
          clock
        ),
      inject: [BOTS, DATABASE, SECRET_CIPHER, TELEGRAM_API_URL, CLOCK]
    }
  ],
  exports: [BOTS, BOT_SECRETS, DESTINATION_TOKENS]
})
export class BotsRunnerModule {}
