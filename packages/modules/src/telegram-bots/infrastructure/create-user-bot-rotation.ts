import type { SecretCipher } from '@quaerentor/kernel'
import type { Database } from '../../database/index.js'
import { rotateUserBots } from '../application/managed-bots.js'
import { PrismaUserBotRepository } from './prisma-user-bot-repository.js'

/** The step of a rotation that moves the tokens of the users' Telegram bots to the current key pair, on the store alone (record 0008). */
export const createUserBotRotation = (
  database: Database,
  cipher: SecretCipher
): ((currentKeyId: string, batch: number) => Promise<number>) => {
  const repository = new PrismaUserBotRepository(database)
  return (currentKeyId, batch) => rotateUserBots(repository, cipher, currentKeyId, batch)
}
