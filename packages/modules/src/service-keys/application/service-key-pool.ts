import type { ApiKeyProvider } from '@quaerentor/contracts'
import type { Clock, Logger, SecretCipher } from '@quaerentor/kernel'
import {
  costOf,
  keyDayOf,
  keyPeriodOf,
  type KeyOutReason,
  type KeyTokens,
  outIn,
  serviceKeyPlace
} from './service-key.js'
import type { ServiceKeyRepository, StoredServiceKey } from './service-key-repository.js'

/** A request reserved on a key of the service: the key to send it with, and what became of it. */
export interface KeyLease {
  readonly id: string
  readonly key: string
  /** The request was answered, and used these tokens. */
  answered(tokens: KeyTokens): Promise<void>
  /** The provider refused the key, or says its quota of the period is used up: it is out of use (`KEY_OUT_REASON`). */
  takeOut(reason: KeyOutReason): Promise<void>
}

/** The usable keys of a provider with requests left in the period, the one with the most left first. */
export async function keysWithRoom(
  repository: ServiceKeyRepository,
  provider: ApiKeyProvider,
  now: Date,
  tried: ReadonlySet<string> = new Set()
): Promise<{ key: StoredServiceKey; period: string }[]> {
  const period = keyPeriodOf(provider, now)
  const keys = (await repository.list(provider)).filter(
    ({ id, out }) => !tried.has(id) && outIn(out, period) === undefined
  )
  const left = await Promise.all(
    keys.map(async (key) => ({ key, period, left: key.cap - (await repository.usageOf(key.id, period)).requests }))
  )
  return left.filter(({ left }) => left > 0).sort((first, second) => second.left - first.left)
}

/** The token of `ServiceKeyRoom` among the providers. */
export const SERVICE_KEY_ROOM = Symbol('ServiceKeyRoom')

/** Whether a provider has a key of the service with room: it needs no private key, so the API can ask it. */
export class ServiceKeyRoom {
  constructor(
    private readonly repository: ServiceKeyRepository,
    private readonly clock: Clock
  ) {}

  async hasRoom(provider: ApiKeyProvider): Promise<boolean> {
    return (await keysWithRoom(this.repository, provider, this.clock.now())).length > 0
  }
}

/** The token of `ServiceKeyPool` among the providers. */
export const SERVICE_KEY_POOL = Symbol('ServiceKeyPool')

/**
 * The runners' side of the service's keys (record 0013): each request of a test run is reserved on the key with the most of its cap left,
 * and goes on with the next when one is spent or refused.
 */
export class ServiceKeyPool {
  constructor(
    private readonly repository: ServiceKeyRepository,
    private readonly cipher: SecretCipher,
    private readonly clock: Clock,
    private readonly log: Logger
  ) {}

  /** Whether a request could be sent now: a test run does not start without it. */
  async hasRoom(provider: ApiKeyProvider): Promise<boolean> {
    return (await keysWithRoom(this.repository, provider, this.clock.now())).length > 0
  }

  /** A request of a provider, counted for a key that is not among `tried`; null when no such key has room. */
  async reserve(provider: ApiKeyProvider, tried: ReadonlySet<string>): Promise<KeyLease | null> {
    for (const { key, period } of await keysWithRoom(this.repository, provider, this.clock.now(), tried)) {
      const day = keyDayOf(this.clock.now())
      if (await this.repository.reserve(key.id, period, key.cap, day)) return this.leaseOf(key, period, day)
    }
    return null
  }

  /** Re-encrypts up to `batch` keys of older key pairs with the current one; the number moved, 0 when none is left (record 0008). */
  async rotate(currentKeyId: string, batch: number): Promise<number> {
    return rotateServiceKeys(this.repository, this.cipher, currentKeyId, batch)
  }

  private leaseOf(stored: StoredServiceKey, period: string, day: string): KeyLease {
    const { id, provider, record, prices } = stored
    return {
      id,
      key: this.cipher.decrypt(record, serviceKeyPlace(id)),
      answered: ({ input, output }) =>
        this.repository.spent(
          id,
          period,
          { inputTokens: input, outputTokens: output, costMicros: costOf(prices, { input, output }) },
          day
        ),
      takeOut: async (reason) => {
        this.log.warn({ serviceKey: id, provider, reason }, 'a key of the service is taken out of use')
        await this.repository.takeOut(id, reason, period)
      }
    }
  }
}

/** The rotation of the service's keys, apart from the pool: the job that moves them needs no clock and no log (record 0008). */
export async function rotateServiceKeys(
  repository: Pick<ServiceKeyRepository, 'ofOtherKeyPairs' | 'replaceRecord'>,
  cipher: SecretCipher,
  currentKeyId: string,
  batch: number
): Promise<number> {
  const keys = await repository.ofOtherKeyPairs(currentKeyId, batch)
  for (const { id, record } of keys) {
    const place = serviceKeyPlace(id)
    const moved = cipher.encrypt(cipher.decrypt(record, place), place)
    await repository.replaceRecord(id, moved, cipher.keyIdOf(moved), record)
  }
  return keys.length
}
