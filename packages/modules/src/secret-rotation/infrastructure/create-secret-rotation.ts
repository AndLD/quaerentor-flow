import type { Logger, SecretCipher } from '@quaerentor/kernel'
import { createApiKeyRotation, createBotApiKeyRotation } from '../../accounts/index.js'
import { createBotSecrets } from '../../bots/index.js'
import type { Database } from '../../database/index.js'
import { createFetcherSecretRotation } from '../../search/index.js'
import { createServiceKeyRotation } from '../../service-keys/index.js'
import { createUserBotRotation } from '../../telegram-bots/index.js'
import { SecretRotation } from '../application/secret-rotation.js'
import { PrismaKeyCensus } from './prisma-key-census.js'

/** How many records a batch moves; each is one short transaction of its own. */
const BATCH = 50

/** The job that moves every stored secret to the current key pair, on the store alone: the runner's command (record 0008, I-124). */
export const createSecretRotation = (
  database: Database,
  cipher: SecretCipher,
  log: Logger,
  batch = BATCH
): SecretRotation =>
  new SecretRotation(
    [
      { name: 'user_api_keys', rotate: createApiKeyRotation(database, cipher) },
      { name: 'bot_api_keys', rotate: createBotApiKeyRotation(database, cipher) },
      { name: 'bot_secrets', rotate: (keyId, size) => createBotSecrets(database, cipher).rotateTokens(keyId, size) },
      {
        name: 'request_secrets',
        rotate: (keyId, size) => createBotSecrets(database, cipher).rotateRequestSecrets(keyId, size)
      },
      { name: 'user_telegram_bots', rotate: createUserBotRotation(database, cipher) },
      { name: 'service_keys', rotate: createServiceKeyRotation(database, cipher) },
      { name: 'outside_fetchers', rotate: createFetcherSecretRotation(database, cipher) }
    ],
    new PrismaKeyCensus(database),
    cipher,
    log,
    batch
  )
