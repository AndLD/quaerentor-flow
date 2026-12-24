import type { ApiKeyProvider } from '@quaerentor/contracts'
import { RUN_TRIGGER, type RunTrigger } from '@quaerentor/kernel'
import type { KeyFinding, OpenedKey, UserKeys } from '../../accounts/index.js'
import type { KeyedRequests } from './keyed-requests.js'
import type { ServiceKeyPool } from './service-key-pool.js'

/** The key that a run sends its requests of a provider with. */
export interface KeyOfRun {
  /** The user's own key, or for a test run a word that `fetch` puts a key of the service in place of */
  readonly key: string
  readonly found?: KeyFinding
  /** Whose key it is, with a bot's own named by a failure; a test run's key of the service has none. */
  readonly owner?: OpenedKey['owner']
  readonly named?: OpenedKey['named']
  /** For a test run: sends a request with a key of the service, and counts it */
  readonly fetch?: KeyedRequests
}

/** What stands where a test run's key goes until `fetch` puts one of the service's there. */
export const SERVICE_KEY_HELD = 'key-of-the-service-held-by-the-pool'

/** The token of `RunKeys` among the providers. */
export const RUN_KEYS = Symbol('RunKeys')

/**
 * Which keys a run spends (record 0013): a test run the service's, and every other run the key of its bot, else of its user's account, never
 * the service's (I-188: the choice between the two is `UserKeys.open`'s, the one place of it).
 */
export class RunKeys {
  constructor(
    private readonly users: Pick<UserKeys, 'open'>,
    private readonly pool: Pick<ServiceKeyPool, 'hasRoom'>,
    private readonly requestsOf: (provider: ApiKeyProvider) => KeyedRequests
  ) {}

  /** Null when there is no key to use: neither the bot nor its user saved one, or for a test run no key of the service has room. */
  async open(
    { userId, botId, trigger }: { readonly userId: string; readonly botId?: string; readonly trigger: RunTrigger },
    provider: ApiKeyProvider
  ): Promise<KeyOfRun | null> {
    if (trigger !== RUN_TRIGGER.Test) return this.users.open(userId, provider, botId)
    if (!(await this.pool.hasRoom(provider))) return null
    return { key: SERVICE_KEY_HELD, fetch: this.requestsOf(provider) }
  }
}
