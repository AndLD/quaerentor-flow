/** The store's client that the composition root of a process provides to every module (record 0003). */
export const DATABASE = Symbol('Database')

/** The process's `Clock` (packages/kernel). */
export const CLOCK = Symbol('Clock')

/**
 * What a handler of a controller answers. A union, because the decorators' metadata of a class type such as `Promise` holds a fallback that
 * never runs, an uncovered branch of every handler (the API's health controller does the same).
 */
export type Answer<Value> = Value | Promise<Value>

/** The API's `SecretEncrypter` (the public key only), or null where no key pair is configured: saving a secret is refused then. */
export const SECRET_ENCRYPTER = Symbol('SecretEncrypter')

/** A runner's `SecretCipher`, with the private keys (record 0008). */
export const SECRET_CIPHER = Symbol('SecretCipher')

/** The API's check of a user's key with its provider (`ApiKeyCheck` of the accounts module). */
export const API_KEY_CHECK = Symbol('ApiKeyCheck')

/** The address of Telegram's Bot API (a stub's in the tests). */
export const TELEGRAM_API_URL = Symbol('TelegramApiUrl')

/** How long the runner waits for Telegram's answer to a call, in milliseconds; a process without it keeps the publisher's own wait. */
export const TELEGRAM_TIMEOUT_MS = Symbol('TelegramTimeoutMs')

/** The runner group of the process (a string): a runner consumes only the queues of its group (record 0002). */
export const RUNNER_GROUP = Symbol('RunnerGroup')

/** How many jobs of each stage's queue the runner handles at once (a `StageConcurrency`, record 0002). */
export const STAGE_CONCURRENCY = Symbol('StageConcurrency')

/** The process's `JobQueue` (record 0004). */
export const JOB_QUEUE = Symbol('JobQueue')

/** The settings of the runs (`RunSettings` of the runs module): the pause after failures. */
export const RUN_SETTINGS = Symbol('RunSettings')

/** The process's `Logger` (packages/kernel). */
export const LOGGER = Symbol('Logger')

/** The address of Tavily's API (a stub's in the tests). */
export const TAVILY_API_URL = Symbol('TavilyApiUrl')

/** The settings of the language model (`GeminiSettings` of the writing module): its address and the names of its models. */
export const GEMINI_SETTINGS = Symbol('GeminiSettings')

/** The process's `Notifier` (packages/kernel), given by the notifications module. */
export const NOTIFIER = Symbol('Notifier')
