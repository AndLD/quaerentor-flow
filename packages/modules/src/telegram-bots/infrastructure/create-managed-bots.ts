import { randomUUID } from 'node:crypto'
import type { Clock, Logger, SecretCipher } from '@quaerentor/kernel'
import { createBotSecrets } from '../../bots/index.js'
import type { Database } from '../../database/index.js'
import { createChatRepository } from '../../service-bot/index.js'
import { ManagedBots } from '../application/managed-bots.js'
import { HttpTelegramBotsApi } from './http-telegram-bots-api.js'
import { PrismaUserBotRepository } from './prisma-user-bot-repository.js'

export interface ManagedBotsSetup {
  readonly database: Database
  readonly cipher: SecretCipher
  readonly apiUrl: string
  /** The service's bot's token */
  readonly token: string
  readonly clock: Clock
  readonly log: Logger
}

/** The managed bots on the store, for the runner's command that replaces their tokens. */
export const createManagedBots = ({ database, cipher, apiUrl, token, clock, log }: ManagedBotsSetup): ManagedBots =>
  new ManagedBots(
    new PrismaUserBotRepository(database),
    createChatRepository(database),
    createBotSecrets(database, cipher),
    new HttpTelegramBotsApi(apiUrl),
    cipher,
    token,
    clock,
    randomUUID,
    log,
    () => Promise.resolve()
  )
