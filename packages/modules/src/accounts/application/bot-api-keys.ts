import type { ServiceKeySwitch } from './service-key-switch.js'
import type { ApiKeyProvider } from '@quaerentor/contracts'
import {
  type Clock,
  failed,
  hintOf,
  type Notifier,
  type Result,
  type SecretEncrypter,
  succeeded
} from '@quaerentor/kernel'
import { API_KEY_VERDICT, type ApiKeyCheck } from './api-key-check.js'
import { API_KEY_FAILURE, type ApiKeyFailure, type ApiKeyStatus, botKeyPlace, failingBotKey } from './api-keys.js'
import type { BotKeyRepository } from './bot-key-repository.js'

/** Why a bot's own key was not saved: as a user's, or the bot is not the user's. */
export const BOT_API_KEY_FAILURE = { ...API_KEY_FAILURE, NotFound: 'not-found' } as const
export type BotApiKeyFailure = ApiKeyFailure | typeof BOT_API_KEY_FAILURE.NotFound

/** The bots of a user that have a key of their own, and for which providers. */
export interface BotWithOwnKeys {
  readonly botId: string
  readonly name: string
  readonly providers: ApiKeyProvider[]
}

/** The token of `BotApiKeys` among the providers. */
export const BOT_API_KEYS = Symbol('BotApiKeys')

/**
 * The API's side of a bot's own keys (I-188), kept as the account's are (record 0008): checked with their provider, encrypted with the public
 * key, answered by their hints only. Only the bot's user may set, list or delete them; a guest of the bot cannot.
 */
export class BotApiKeys {
  constructor(
    private readonly repository: BotKeyRepository,
    private readonly encrypter: SecretEncrypter | null,
    private readonly check: ApiKeyCheck,
    private readonly clock: Clock,
    private readonly notifier: Pick<Notifier, 'settle'>,
    private readonly serviceSwitch: ServiceKeySwitch = { isOn: () => Promise.resolve(false) }
  ) {}

  /** Whether an admin put the user's bots on the service's keys: a bot's own keys stay saved and are not used then (task 13.21). */
  onServiceKeys(userId: string): Promise<boolean> {
    return this.serviceSwitch.isOn(userId)
  }

  /** The status of the saved key: a key whose quota is used up is the bot's too, and is saved with that state. */
  async save(
    userId: string,
    botId: string,
    provider: ApiKeyProvider,
    key: string
  ): Promise<Result<ApiKeyStatus, BotApiKeyFailure>> {
    if ((await this.repository.nameOfOwnBot(userId, botId)) === null) return failed(BOT_API_KEY_FAILURE.NotFound)
    if (this.encrypter === null) return failed(API_KEY_FAILURE.NotConfigured)
    const verdict = await this.check.verdictOf(provider, key)
    if (verdict === API_KEY_VERDICT.Refused || verdict === API_KEY_VERDICT.Unavailable) return failed(verdict)
    const record = this.encrypter.encrypt(key, botKeyPlace(botId, provider))
    const status = { provider, hint: hintOf(key), state: verdict, updatedAt: this.clock.now() }
    const kept = await this.repository.save(userId, {
      botId,
      provider,
      record,
      hint: status.hint,
      keyId: this.encrypter.keyIdOf(record),
      state: status.state,
      at: status.updatedAt
    })
    // The bot was deleted while the provider was asked: nothing is kept
    if (!kept) return failed(BOT_API_KEY_FAILURE.NotFound)
    // The old key's failing ends with it; what a run finds of this one is told anew
    await this.notifier.settle(userId, failingBotKey(botId, provider))
    return succeeded(status)
  }

  /** False when the bot is not the user's, or has no key of its own of this provider. */
  async delete(userId: string, botId: string, provider: ApiKeyProvider): Promise<boolean> {
    if ((await this.repository.nameOfOwnBot(userId, botId)) === null) return false
    const deleted = await this.repository.delete(botId, provider)
    if (deleted) await this.notifier.settle(userId, failingBotKey(botId, provider))
    return deleted
  }

  /** The bot's own keys, or nothing when the bot is not the user's. */
  async list(userId: string, botId: string): Promise<ApiKeyStatus[] | null> {
    if ((await this.repository.nameOfOwnBot(userId, botId)) === null) return null
    const keys = await this.repository.list(botId)
    return keys.map(({ provider, hint, state, at }) => ({
      provider: provider as ApiKeyProvider,
      hint,
      state,
      updatedAt: at
    }))
  }

  /** The user's bots that have a key of their own: the account's page says that they do not use its key. */
  async ofUser(userId: string): Promise<BotWithOwnKeys[]> {
    const bots = await this.repository.ofUser(userId)
    return bots.map(({ botId, name, providers }) => ({ botId, name, providers: providers as ApiKeyProvider[] }))
  }
}
