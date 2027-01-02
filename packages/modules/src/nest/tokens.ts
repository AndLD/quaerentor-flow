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

/** The address of the queue's Redis, which the door of the outside sources keeps its turns on (record 0015); a process without it keeps them in its own memory. */
export const REDIS_URL = Symbol('RedisUrl')

/** The process's `JobQueue` (record 0004). */
export const JOB_QUEUE = Symbol('JobQueue')

/** The process's `ResourceSamples`: the use of resources over time, kept in the queue's server (task 13.17). */
export const RESOURCE_SAMPLES = Symbol('ResourceSamples')

/** The settings of the runs (`RunSettings` of the runs module): the pause after failures. */
export const RUN_SETTINGS = Symbol('RunSettings')

/** The process's `Logger` (packages/kernel). */
export const LOGGER = Symbol('Logger')

/** The address of Tavily's API (a stub's in the tests). */
export const TAVILY_API_URL = Symbol('TavilyApiUrl')

/**
 * The sends of the keyed requests of a provider that reads from outside, by the provider: the door's, which the keys of the service's pool send their
 * requests with (28.3). A process that has none sends them as they are.
 */
export const OUTSIDE_SENDS = Symbol('OutsideSends')

/** The settings of the language model (`GeminiSettings` of the writing module): its address and the names of its models. */
export const GEMINI_SETTINGS = Symbol('GeminiSettings')

/** The process's `Notifier` (packages/kernel), given by the notifications module. */
export const NOTIFIER = Symbol('Notifier')

/** The public name of the service's Telegram bot, which the API links to (record 0013); empty where the service has none. */
export const SERVICE_BOT_NAME = Symbol('ServiceBotName')

/** The service's Telegram bot in a runner: its token, whether this runner polls its updates, and the site it leads to (record 0013). */
export const SERVICE_BOT_SETTINGS = Symbol('ServiceBotSettings')

export interface ServiceBotSettings {
  readonly apiUrl: string
  /** Empty where the service has no Telegram bot */
  readonly token: string
  readonly polls: boolean
  readonly siteUrl: string
  /** The address of support (`SUPPORT_EMAIL`, else `LEGAL_CONTACT_EMAIL`), which the bot gives a reader who writes to it; empty where none is set */
  readonly contact: string
}

/** What keeps the bots that the service's bot manages (21.10): a runner that has none keeps no token. */
export const MANAGED_BOT_LISTENER = Symbol('ManagedBotListener')

/**
 * The process's `IncidentReporter` (record 0010): the composition root gives the adapter of the module `support`; a module that takes it
 * optionally reports nowhere without it.
 */
export const INCIDENT_REPORTER = Symbol('IncidentReporter')
