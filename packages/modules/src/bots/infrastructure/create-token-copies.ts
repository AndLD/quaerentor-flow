import type { SecretEncrypter } from '@quaerentor/kernel'
import type { Database } from '../../database/index.js'
import { replaceCopies } from '../application/replace-copies.js'
import { PrismaDestinationTokenRepository } from './prisma-destination-token-repository.js'

/** The copies of a Telegram bot's token, for the API, which only encrypts. */
export const createTokenCopies = (
  database: Database,
  encrypter: SecretEncrypter
): { replaceCopies: (telegramBotId: string, token: string, at: Date) => Promise<void> } => ({
  replaceCopies: (telegramBotId, token, at) =>
    replaceCopies(new PrismaDestinationTokenRepository(database), encrypter, telegramBotId, token, at)
})
