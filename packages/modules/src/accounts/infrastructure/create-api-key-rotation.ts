import type { SecretCipher } from '@quaerentor/kernel'
import type { Database } from '../../database/index.js'
import { rotateApiKeys } from '../application/api-keys.js'
import { PrismaApiKeyRepository } from './prisma-api-key-repository.js'

/** The step of a rotation that moves the users' keys to the current key pair, on the store alone (record 0008). */
export const createApiKeyRotation = (
  database: Database,
  cipher: SecretCipher
): ((currentKeyId: string, batch: number) => Promise<number>) => {
  const repository = new PrismaApiKeyRepository(database)
  return (currentKeyId, batch) => rotateApiKeys(repository, cipher, currentKeyId, batch)
}
