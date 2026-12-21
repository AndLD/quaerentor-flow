import type { ApiKeyProvider } from '@quaerentor/contracts'
import { type Clock, failed, hintOf, type Result, type SecretEncrypter, succeeded } from '@quaerentor/kernel'
import { API_KEY_VERDICT, type ApiKeyCheck } from '../../accounts/index.js'
import {
  DEFAULT_KEY_CAPS,
  FREE_PRICES,
  fingerprintOf,
  keyPeriodOf,
  type KeyOutReason,
  type KeyPrices,
  outIn,
  serviceKeyPlace
} from '../domain/service-key.js'
import type { KeyUsage, ServiceKeyRepository } from './service-key-repository.js'

/** Why a key of the service was not added. */
export const SERVICE_KEY_FAILURE = {
  NotConfigured: 'not-configured',
  /** The service has this key already: a second one would give it a second cap */
  Known: 'known',
  Refused: API_KEY_VERDICT.Refused,
  Unavailable: API_KEY_VERDICT.Unavailable
} as const
export type ServiceKeyFailure = (typeof SERVICE_KEY_FAILURE)[keyof typeof SERVICE_KEY_FAILURE]

export interface NewServiceKey {
  readonly provider: ApiKeyProvider
  readonly label: string
  readonly key: string
  readonly cap?: number
  readonly prices?: Partial<KeyPrices>
}

/** A key as an admin sees it: its hint, its cap and what its period spent, never the key. */
export interface ServiceKeyStatus {
  readonly id: string
  readonly provider: ApiKeyProvider
  readonly label: string
  readonly hint: string
  readonly cap: number
  readonly period: string
  readonly usage: KeyUsage
  /** Why it is out of use; none when it can be used */
  readonly outFor?: KeyOutReason
}

/** The admin's side of the service's keys (record 0013): checked with their provider, encrypted with the public key, answered by their hints. */
export class ServiceKeys {
  constructor(
    private readonly repository: ServiceKeyRepository,
    private readonly encrypter: SecretEncrypter | null,
    private readonly check: ApiKeyCheck,
    private readonly clock: Clock,
    private readonly newId: () => string
  ) {}

  /** The id of the key added; a key whose quota is used up today is the service's too. */
  async add({ provider, label, key, cap, prices }: NewServiceKey): Promise<Result<string, ServiceKeyFailure>> {
    if (this.encrypter === null) return failed(SERVICE_KEY_FAILURE.NotConfigured)
    const verdict = await this.check.verdictOf(provider, key)
    if (verdict === API_KEY_VERDICT.Refused || verdict === API_KEY_VERDICT.Unavailable) return failed(verdict)
    const fingerprint = fingerprintOf(provider, key)
    if ((await this.repository.list(provider)).some((known) => known.fingerprint === fingerprint)) {
      return failed(SERVICE_KEY_FAILURE.Known)
    }
    const id = this.newId()
    const record = this.encrypter.encrypt(key, serviceKeyPlace(id))
    await this.repository.add({
      id,
      provider,
      label,
      record,
      hint: hintOf(key),
      fingerprint,
      keyId: this.encrypter.keyIdOf(record),
      cap: cap ?? DEFAULT_KEY_CAPS[provider],
      prices: { ...FREE_PRICES, ...prices },
      createdAt: this.clock.now()
    })
    return succeeded(id)
  }

  async list(): Promise<ServiceKeyStatus[]> {
    const at = this.clock.now()
    return Promise.all(
      (await this.repository.list()).map(async ({ id, provider, label, hint, cap, out }) => {
        const period = keyPeriodOf(provider, at)
        const usage = await this.repository.usageOf(id, period)
        const outFor = outIn(out, period)
        return { id, provider, label, hint, cap, period, usage, ...(outFor && { outFor }) }
      })
    )
  }

  /** Puts a refused or spent key back into use; false when no key has the id. */
  putBack(id: string): Promise<boolean> {
    return this.repository.putBack(id)
  }

  remove(id: string): Promise<boolean> {
    return this.repository.remove(id)
  }
}
