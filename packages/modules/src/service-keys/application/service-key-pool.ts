import type { ApiKeyProvider } from '@quaerentor/contracts'
import type { Clock, Logger, SecretCipher } from '@quaerentor/kernel'
import {
  capOfUse,
  costOf,
  DEFAULT_KEPT_FOR_TESTS_PERCENT,
  keyDayOf,
  keyPeriodOf,
  KEY_USE,
  type KeyOutReason,
  type KeyUse,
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

/** What every key's cap keeps for the test runs, in hundredths, read when a request is reserved (the admin's value, else the default). */
export type KeptForTests = () => Promise<number>

/**
 * The usable keys of a provider with requests left in the period for a use, the one with the most left first. A bot's request leaves the part
 * of the cap kept for the test runs (`keptPercent`); a test run's takes the whole cap.
 */
export async function keysWithRoom(
  repository: ServiceKeyRepository,
  provider: ApiKeyProvider,
  now: Date,
  tried: ReadonlySet<string> = new Set(),
  use: KeyUse = KEY_USE.Test,
  keptPercent = DEFAULT_KEPT_FOR_TESTS_PERCENT
): Promise<{ key: StoredServiceKey; period: string; cap: number }[]> {
  const period = keyPeriodOf(provider, now)
  const keys = (await repository.list(provider)).filter(
    ({ id, out }) => !tried.has(id) && outIn(out, period) === undefined
  )
  const left = await Promise.all(
    keys.map(async (key) => {
      const cap = capOfUse(key.cap, use, keptPercent)
      return { key, period, cap, left: cap - (await repository.usageOf(key.id, period)).requests }
    })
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
    private readonly log: Logger,
    private readonly keptForTests: KeptForTests = () => Promise.resolve(DEFAULT_KEPT_FOR_TESTS_PERCENT)
  ) {}

  /** Whether a test run's request could be sent now: a test run does not start without it. */
  async hasRoom(provider: ApiKeyProvider): Promise<boolean> {
    return (await keysWithRoom(this.repository, provider, this.clock.now())).length > 0
  }

  /**
   * A request of a provider for a use, counted for a key that is not among `tried`; null when no such key has room. A bot's request counts
   * against the cap less the part kept for the test runs, in the one statement that counts it, so that bots and tests at once never pass it.
   */
  async reserve(
    provider: ApiKeyProvider,
    tried: ReadonlySet<string>,
    use: KeyUse = KEY_USE.Test
  ): Promise<KeyLease | null> {
    const kept = await this.keptForTests()
    for (const { key, period, cap } of await keysWithRoom(
      this.repository,
      provider,
      this.clock.now(),
      tried,
      use,
      kept
    )) {
      const day = keyDayOf(this.clock.now())
      if (await this.repository.reserve(key.id, period, cap, day, use)) return this.leaseOf(key, period, day)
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
