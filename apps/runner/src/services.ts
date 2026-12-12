import type { Clock, JobQueue, Logger, SecretCipher } from '@news-bot/kernel'
import type { Database } from '@news-bot/modules/database'
import type { RunSettings } from '@news-bot/modules/runs'
import type { GeminiSettings } from '@news-bot/modules/writing'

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
  readonly logger: Logger
  /** The addresses of the outside services the stages call (stubs' in the tests). */
  readonly tavilyApiUrl: string
  readonly gemini: GeminiSettings
  readonly telegramApiUrl: string
}
