import type { ApiKeyProvider } from '@quaerentor/contracts'
import { RUN_TRIGGER, type RunTrigger } from '@quaerentor/kernel'
import { KEY_SOURCE, type KeyFinding, type OpenedKey, SERVICE_KEY_HELD, type UserKeys } from '../../accounts/index.js'
import type { KeyedRequests } from './keyed-requests.js'
import type { ServiceKeyPool } from './service-key-pool.js'
import { KEY_USE, type KeyUse } from './service-key.js'

/** The key that a run sends its requests of a provider with. */
export interface KeyOfRun {
  /** The user's own key, or for a test run a word that `fetch` puts a key of the service in place of */
  readonly key: string
  readonly found?: KeyFinding
  /** Whose key it is, with a bot's own named by a failure; a test run's key of the service has none. */
  readonly owner?: OpenedKey['owner']
  readonly named?: OpenedKey['named']
  readonly fault?: OpenedKey['fault']
  /** For a test run: sends a request with a key of the service, and counts it */
  readonly fetch?: KeyedRequests
}

export { SERVICE_KEY_HELD }

/** The token of `RunKeys` among the providers. */
export const RUN_KEYS = Symbol('RunKeys')

/**
 * Which keys a run spends: a test run the service's (record 0013); the run of a user an admin put on the service's keys the service's too
 * (task 13.21), without the part kept for the tests; every other run the key of its bot, else of its user's account, never the service's. The
 * choice is `UserKeys.open`'s, the one place of it (`chooseKey`); this only puts a key of the service where it chose one.
 */
export class RunKeys {
  constructor(
    private readonly users: Pick<UserKeys, 'open'>,
    private readonly pool: Pick<ServiceKeyPool, 'hasRoom'>,
    private readonly requestsOf: (provider: ApiKeyProvider, use: KeyUse) => KeyedRequests
  ) {}

  /**
   * Null when there is no key to use: neither the bot nor its user saved one, or for a test run no key of the service has room. For a user on
   * the service's keys it is never null: with no key left the request fails with that reason (`ServiceKeysExhausted`), and never goes on
   * with the user's keys.
   */
  async open(
    { userId, botId, trigger }: { readonly userId: string; readonly botId?: string; readonly trigger: RunTrigger },
    provider: ApiKeyProvider
  ): Promise<KeyOfRun | null> {
    if (trigger !== RUN_TRIGGER.Test) {
      const opened = await this.users.open(userId, provider, botId)
      if (opened?.owner.source !== KEY_SOURCE.Service) return opened
      return { ...opened, fetch: this.requestsOf(provider, KEY_USE.Bots) }
    }
    if (!(await this.pool.hasRoom(provider))) return null
    return { key: SERVICE_KEY_HELD, fetch: this.requestsOf(provider, KEY_USE.Test) }
  }
}
