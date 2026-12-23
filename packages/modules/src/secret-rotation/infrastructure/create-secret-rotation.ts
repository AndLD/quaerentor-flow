import type { Logger, SecretCipher } from '@quaerentor/kernel'
import { createApiKeyRotation } from '../../accounts/index.js'
import { createBotSecrets } from '../../bots/index.js'
import type { Database } from '../../database/index.js'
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
      // The tokens of the destinations, then the secret headers of the data requests
      {
        name: 'bot_secrets and request_secrets',
        rotate: (keyId, size) => createBotSecrets(database, cipher).rotate(keyId, size)
      },
      { name: 'user_telegram_bots', rotate: createUserBotRotation(database, cipher) },
      { name: 'service_keys', rotate: createServiceKeyRotation(database, cipher) }
    ],
    new PrismaKeyCensus(database),
    cipher,
    log,
    batch
  )
