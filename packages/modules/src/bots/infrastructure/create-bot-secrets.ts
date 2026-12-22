import type { SecretCipher } from '@quaerentor/kernel'
import type { Database } from '../../database/index.js'
import { BotSecrets } from '../application/bot-secrets.js'
import { PrismaDestinationTokenRepository } from './prisma-destination-token-repository.js'
import { PrismaRequestSecretRepository } from './prisma-request-secret-repository.js'

export const createBotSecrets = (database: Database, cipher: SecretCipher): BotSecrets =>
  new BotSecrets(new PrismaDestinationTokenRepository(database), new PrismaRequestSecretRepository(database), cipher)
