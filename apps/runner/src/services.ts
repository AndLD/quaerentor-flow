import type { ServiceBotSettings } from '@quaerentor/modules/nest'
import type { Clock, JobQueue, Logger, SecretCipher, StageConcurrency } from '@quaerentor/kernel'
import type { Database } from '@quaerentor/modules/database'
import type { RunSettings } from '@quaerentor/modules/runs'
import type { GeminiSettings } from '@quaerentor/modules/writing'

/** What the runner's process makes at its start and its modules share. */
export interface RunnerServices {
  readonly database: Database
  readonly queue: JobQueue
  readonly clock: Clock
  /** The private keys of the secrets (record 0008): only the runners hold them. */
  readonly cipher: SecretCipher
  readonly runSettings: RunSettings
  /** The runner group of the process: it consumes only the queues of its group (record 0002). */
  readonly runnerGroup: string
  /** How many jobs of each stage's queue are handled at once. */
  readonly stageConcurrency: StageConcurrency
  readonly logger: Logger
  /** The addresses of the outside services the stages call (stubs' in the tests). */
  readonly tavilyApiUrl: string
  readonly gemini: GeminiSettings
  readonly telegramApiUrl: string
  /** The service's own Telegram bot (record 0013). */
  readonly serviceBot: ServiceBotSettings
  /** The queue's Redis, where the door of the outside sources keeps its turns shared with the other processes; without it, in this process's memory. */
  readonly redisUrl?: string
  /** Without it, the publisher's own wait for an answer. */
  readonly telegramTimeoutMs?: number
}
