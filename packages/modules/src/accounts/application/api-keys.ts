import { API_KEY_PROVIDER, API_KEY_STATE, type ApiKeyProvider, type ApiKeyState } from '@quaerentor/contracts'
import {
  type Clock,
  failed,
  hintOf,
  NOTIFICATION_KIND,
  type Notifier,
  OWN_FAULT,
  type OwnFault,
  type Result,
  type SecretCipher,
  type SecretEncrypter,
  type SecretPlace,
  succeeded
} from '@quaerentor/kernel'
import { API_KEY_VERDICT, type ApiKeyCheck } from './api-key-check.js'
import type { ApiKeyRepository } from './api-key-repository.js'
import type { BotKeyRepository } from './bot-key-repository.js'
import { chooseKey, KEY_SOURCE } from './choose-key.js'
import type { ServiceKeySwitch } from './service-key-switch.js'

/** Where a user's key of a provider is kept: a record opens only there (record 0008). */
export const apiKeyPlace = (userId: string, provider: string): SecretPlace => ({
  table: 'user_api_keys',
  rowId: `${userId}/${provider}`,
  field: 'key'
})

/** Where a bot's own key of a provider is kept: a record opens only there (record 0008, I-188). */
export const botKeyPlace = (botId: string, provider: string): SecretPlace => ({
  table: 'bot_api_keys',
  rowId: `${botId}/${provider}`,
  field: 'key'
})

/** The name of a user's key that fails, which goes on until a request with the key succeeds, or the key is replaced or deleted. */
const failingKey = (provider: string): string => `api-key:${provider}`

/** The same for a bot's own key, which fails apart from the account's. */
export const failingBotKey = (botId: string, provider: string): string => `api-key:${provider}:${botId}`

/** How a notification names a provider. */
const PROVIDER_NAMES: Readonly<Record<ApiKeyProvider, string>> = {
  [API_KEY_PROVIDER.Tavily]: 'Tavily',
  [API_KEY_PROVIDER.Gemini]: 'Gemini'
}

/** A key that is set: its hint and what is known of it, never the key. */
export interface ApiKeyStatus {
  readonly provider: ApiKeyProvider
  readonly hint: string
  readonly state: ApiKeyState
  readonly updatedAt: Date
}

/** Why a key was not saved. */
export const API_KEY_FAILURE = {
  /** The API has no key pair of the secrets configured. */
  NotConfigured: 'not-configured',
  Refused: API_KEY_VERDICT.Refused,
  Unavailable: API_KEY_VERDICT.Unavailable
} as const
export type ApiKeyFailure = (typeof API_KEY_FAILURE)[keyof typeof API_KEY_FAILURE]

/** The token of `ApiKeys` among the providers. */
export const API_KEYS = Symbol('ApiKeys')

/** The API's side of a user's keys (Q10): checked with their provider, encrypted with the public key, answered by their hints only. */
export class ApiKeys {
  constructor(
    private readonly repository: ApiKeyRepository,
    private readonly encrypter: SecretEncrypter | null,
    private readonly check: ApiKeyCheck,
    private readonly clock: Clock,
    private readonly notifier: Pick<Notifier, 'settle'>,
    private readonly serviceSwitch: ServiceKeySwitch = { isOn: () => Promise.resolve(false) }
  ) {}

  /** Whether an admin put the user's bots on the service's keys: the cabinet then asks for no key (task 13.21). */
  onServiceKeys(userId: string): Promise<boolean> {
    return this.serviceSwitch.isOn(userId)
  }

  /** The status of the saved key: a key whose quota is used up is the user's too, and is saved with that state. */
  async save(userId: string, provider: ApiKeyProvider, key: string): Promise<Result<ApiKeyStatus, ApiKeyFailure>> {
    if (this.encrypter === null) return failed(API_KEY_FAILURE.NotConfigured)
    const verdict = await this.check.verdictOf(provider, key)
    if (verdict === API_KEY_VERDICT.Refused || verdict === API_KEY_VERDICT.Unavailable) return failed(verdict)
    const record = this.encrypter.encrypt(key, apiKeyPlace(userId, provider))
    const status = { provider, hint: hintOf(key), state: verdict, updatedAt: this.clock.now() }
    await this.repository.save({
      userId,
      provider,
      record,
      hint: status.hint,
      keyId: this.encrypter.keyIdOf(record),
      state: status.state,
      at: status.updatedAt
    })
    // The old key's failing ends with it; what a run finds of this one is told anew
    await this.notifier.settle(userId, failingKey(provider))
    return succeeded(status)
  }

  async delete(userId: string, provider: ApiKeyProvider): Promise<boolean> {
    const deleted = await this.repository.delete(userId, provider)
    if (deleted) await this.notifier.settle(userId, failingKey(provider))
    return deleted
  }

  async list(userId: string): Promise<ApiKeyStatus[]> {
    const keys = await this.repository.list(userId)
    return keys.map(({ provider, hint, state, at }) => ({
      provider: provider as ApiKeyProvider,
      hint,
      state,
      updatedAt: at
    }))
  }
}

/** What a request with a user's key told of it. */
export type KeyFinding = (state: ApiKeyState) => Promise<void>

/** Whose key it is: the account's, or a bot's own with the bot's name (a failure of it names both). */
export type KeyOwner =
  | { readonly source: typeof KEY_SOURCE.Account }
  | { readonly source: typeof KEY_SOURCE.Bot; readonly botId: string; readonly botName: string }
  /** The user is on the service's keys: no key is opened here, and the run takes one of the service's (`RunKeys`). */
  | { readonly source: typeof KEY_SOURCE.Service }

/** What stands where a key goes until a key of the service is put there by the request that sends it; it is no key. */
export const SERVICE_KEY_HELD = 'key-of-the-service-held-by-the-pool'

/** A key opened for a run. */
export interface OpenedKey {
  readonly key: string
  readonly found: KeyFinding
  readonly owner: KeyOwner
  /**
   * A failure's reason, with whose key failed when it was a bot's own that the provider refused or found spent: the provider, the bot, and
   * that the account's key was not tried in its place. Every other reason stays as it is.
   */
  readonly named: (reason: string) => string
  /** What the provider found of the user's or the bot's own key in this run when it refused it or its quota was used up (task 18.3). */
  readonly fault?: () => OwnFault | undefined
}

/** The key opened for a user on the service's keys: it holds nothing, and a state found of it is not kept for the user. */
const serviceKey = (): OpenedKey => ({
  key: SERVICE_KEY_HELD,
  owner: { source: KEY_SOURCE.Service },
  found: () => Promise.resolve(),
  named: (reason) => reason,
  // The service's keys are the service's: their failure is its own incident
  fault: () => undefined
})

/** The token of `UserKeys` among the providers. */
export const USER_KEYS = Symbol('UserKeys')

/**
 * The runner's side of the keys of the users and of their bots: opened just before the call that needs one, and moved to the current key
 * pair by a rotation. `open` is the one place that chooses the key a bot's runs spend ({@link chooseKey}).
 */
export class UserKeys {
  constructor(
    private readonly repository: ApiKeyRepository,
    private readonly cipher: SecretCipher,
    private readonly notifier: Pick<Notifier, 'tellOngoing' | 'settle'>,
    private readonly botKeys: BotKeyRepository,
    private readonly serviceSwitch: ServiceKeySwitch = { isOn: () => Promise.resolve(false) }
  ) {}

  /**
   * A user's own key of a provider, the account's, or nothing when they saved none or are on the service's keys, whose requests this does not
   * send. It is for what belongs to no bot (a library entry's tags).
   */
  async keyOf(userId: string, provider: ApiKeyProvider): Promise<string | null> {
    const opened = await this.open(userId, provider)
    return opened === null || opened.owner.source === KEY_SOURCE.Service ? null : opened.key
  }

  /**
   * The key a request of a provider is sent with, with the way to keep what a run finds of it, or nothing when none is saved. For a bot (`botId`)
   * it is the bot's own key when it has one, else the user's; without a bot, the user's. For a user on the service's keys it is no key but the
   * mark of the service's: nothing of theirs is read or opened, and `RunKeys` puts a key of the service in its place.
   */
  async open(userId: string, provider: ApiKeyProvider, botId?: string): Promise<OpenedKey | null> {
    const service = await this.serviceSwitch.isOn(userId)
    // The keys of a user on the service's are not read: they stay saved and are not used
    const own = service || botId === undefined ? null : await this.botKeys.recordOf(botId, provider)
    const record = service ? null : await this.repository.recordOf(userId, provider)
    const source = chooseKey({ bot: own !== null, account: record !== null, service })
    if (source === KEY_SOURCE.Service) return serviceKey()
    if (source === KEY_SOURCE.Bot && own !== null && botId !== undefined) {
      return this.opened(
        this.cipher.decrypt(own.record, botKeyPlace(botId, provider)),
        { source, botId, botName: own.botName },
        provider,
        userId,
        (state) => this.botKeys.setState(botId, provider, own.record, state)
      )
    }
    if (source === KEY_SOURCE.Account && record !== null) {
      return this.opened(
        this.cipher.decrypt(record, apiKeyPlace(userId, provider)),
        { source },
        provider,
        userId,
        (state) => this.repository.setState(userId, provider, record, state)
      )
    }
    return null
  }

  private opened(
    key: string,
    owner: KeyOwner,
    provider: ApiKeyProvider,
    userId: string,
    keep: (state: ApiKeyState) => Promise<void>
  ): OpenedKey {
    let known: ApiKeyState | undefined
    let told: ApiKeyState | undefined
    return {
      key,
      owner,
      // Each request with the key tells its state: only a change is written
      found: async (state) => {
        told = state
        if (state === known) return
        known = state
        await keep(state)
        await this.tellOfState(userId, provider, owner, state)
      },
      named: (reason) =>
        owner.source === KEY_SOURCE.Bot && (told === API_KEY_STATE.Invalid || told === API_KEY_STATE.QuotaUsedUp)
          ? `${PROVIDER_NAMES[provider]} refused the own key of the bot "${owner.botName}" (${
              told === API_KEY_STATE.Invalid ? 'it is invalid' : 'its quota is used up'
            }); the key of the account is not used in its place: ${reason}`
          : reason,
      fault: () =>
        told === API_KEY_STATE.Invalid
          ? OWN_FAULT.KeyInvalid
          : told === API_KEY_STATE.QuotaUsedUp
            ? OWN_FAULT.QuotaUsedUp
            : undefined
    }
  }

  private tellOfState(userId: string, provider: ApiKeyProvider, owner: KeyOwner, state: ApiKeyState): Promise<void> {
    const name = owner.source === KEY_SOURCE.Bot ? failingBotKey(owner.botId, provider) : failingKey(provider)
    if (state === API_KEY_STATE.Valid) return this.notifier.settle(userId, name)
    return this.notifier.tellOngoing(userId, name, {
      kind: NOTIFICATION_KIND.ApiKeyFailing,
      params: {
        service: PROVIDER_NAMES[provider],
        state,
        ...(owner.source === KEY_SOURCE.Bot && { botName: owner.botName, botId: owner.botId })
      }
    })
  }

  /** Re-encrypts up to `batch` keys of older key pairs with the current one; the number moved, 0 when none is left (record 0008). */
  async rotate(currentKeyId: string, batch: number): Promise<number> {
    return rotateApiKeys(this.repository, this.cipher, currentKeyId, batch)
  }
}

/** The rotation of the users' keys, apart from the class: the job that moves them needs no check and no notifier (record 0008). */
export async function rotateApiKeys(
  repository: Pick<ApiKeyRepository, 'ofOtherKeys' | 'replaceRecord'>,
  cipher: SecretCipher,
  currentKeyId: string,
  batch: number
): Promise<number> {
  const keys = await repository.ofOtherKeys(currentKeyId, batch)
  for (const key of keys) {
    const place = apiKeyPlace(key.userId, key.provider)
    const record = cipher.encrypt(cipher.decrypt(key.record, place), place)
    await repository.replaceRecord({ ...key, record, keyId: cipher.keyIdOf(record) }, key.record)
  }
  return keys.length
}

/** The same for the keys of the bots (I-188). */
export async function rotateBotApiKeys(
  repository: Pick<BotKeyRepository, 'ofOtherKeys' | 'replaceRecord'>,
  cipher: SecretCipher,
  currentKeyId: string,
  batch: number
): Promise<number> {
  const keys = await repository.ofOtherKeys(currentKeyId, batch)
  for (const key of keys) {
    const place = botKeyPlace(key.botId, key.provider)
    const record = cipher.encrypt(cipher.decrypt(key.record, place), place)
    await repository.replaceRecord({ ...key, record, keyId: cipher.keyIdOf(record) }, key.record)
  }
  return keys.length
}
