import type { Clock, JobQueue, Logger, SecretEncrypter } from '@quaerentor/kernel'
import type { RunSettings } from '@quaerentor/modules/runs'
import type { ApiKeyCheck, FileStorage, Identity } from '@quaerentor/modules/accounts'
import type { Database } from '@quaerentor/modules/database'
import type { AlarmChannel } from '@quaerentor/modules/notifications'
import type { Readiness } from './readiness.js'

/** What the API's process makes at its start and its modules share. */
export interface ApiServices {
  readonly isReady: Readiness
  readonly database: Database
  /** The user pool, the check of its tokens and the key of the sessions (record 0005). */
  readonly identity: Identity
  /** The users' files in the bucket of the environment (record 0006), or a storage that keeps none. */
  readonly files: FileStorage
  readonly clock: Clock
  readonly log: Logger
  /** The public key's encrypter of the secrets (record 0008), or null when none is configured: saving a secret is refused then. */
  readonly encrypter: SecretEncrypter | null
  /** The address of Telegram's Bot API, which checks a destination's token. */
  readonly telegramApiUrl: string
  /** The check of a user's key with its provider when it is saved. */
  readonly keyCheck: ApiKeyCheck
  readonly queue: JobQueue
  readonly runSettings: RunSettings
  /** The admins' alarm chat (task 15.7). */
  readonly alarms: AlarmChannel
}
