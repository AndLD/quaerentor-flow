import { randomUUID } from 'node:crypto'
import { Module } from '@nestjs/common'
import type { Clock, JobQueue, SecretCipher, SecretEncrypter } from '@quaerentor/kernel'
import { AccountsModule } from '../accounts/index.js'
import { PlansModule, PlansRunnerModule, USER_LIMITS, type UserLimits } from '../plans/index.js'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE, JOB_QUEUE, SECRET_CIPHER, SECRET_ENCRYPTER, TELEGRAM_API_URL } from '../nest/index.js'
import { storedSchedule } from '../service-defaults/index.js'
import { BotSchedules } from './application/bot-schedules.js'
import { BOT_SECRETS, BotSecrets } from './application/bot-secrets.js'
import { BOT_DRAFTS, BotDrafts } from './application/bot-drafts.js'
import { BOTS, Bots } from './application/bots.js'
import { DESTINATION_TOKENS, DestinationTokens } from './application/destination-tokens.js'
import { REQUEST_SECRETS, RequestSecrets } from './application/request-secrets.js'
import { PrismaBotDraftRepository } from './infrastructure/prisma-bot-draft-repository.js'
import { PrismaBotRepository } from './infrastructure/prisma-bot-repository.js'
import { PrismaDestinationTokenRepository } from './infrastructure/prisma-destination-token-repository.js'
import { PrismaRequestSecretRepository } from './infrastructure/prisma-request-secret-repository.js'
import { TelegramChannelCheck } from './infrastructure/telegram-channel-check.js'
import { BotDraftsController } from './interfaces/bot-drafts.controller.js'
import { BotsController } from './interfaces/bots.controller.js'

/** The facade of the bots, which both processes take. */
const botsProvider = {
  provide: BOTS,
  useFactory: (database: Database, queue: JobQueue, clock: Clock, limits: UserLimits): Bots =>
    new Bots(
      new PrismaBotRepository(database),
      new BotSchedules(queue),
      clock,
      randomUUID,
      limits,
      storedSchedule(database)
    ),
  inject: [DATABASE, JOB_QUEUE, CLOCK, USER_LIMITS]
}

/** The API's part of the bots: their routes, and their tokens encrypted with the public key only. */
@Module({
  imports: [AccountsModule, PlansModule],
  controllers: [BotsController, BotDraftsController],
  providers: [
    botsProvider,
    {
      provide: BOT_DRAFTS,
      useFactory: (bots: Bots, database: Database, clock: Clock) =>
        new BotDrafts(new PrismaBotRepository(database), new PrismaBotDraftRepository(database), bots, clock),
      inject: [BOTS, DATABASE, CLOCK]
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
      useFactory: (bots: Bots, database: Database, encrypter: SecretEncrypter | null, clock: Clock) =>
        new RequestSecrets(bots, new PrismaRequestSecretRepository(database), encrypter, clock),
      inject: [BOTS, DATABASE, SECRET_ENCRYPTER, CLOCK]
    }
  ],
  exports: [BOTS, BOT_DRAFTS, REQUEST_SECRETS]
})
export class BotsModule {}

/** The runner's part of the bots: the facade (the snapshot a run took, the pause after failures) and the tokens, opened with the private keys. */
@Module({
  imports: [PlansRunnerModule],
  providers: [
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
