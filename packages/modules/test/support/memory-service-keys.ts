import type {
  KeyUsage,
  ServiceKeyRepository,
  StoredServiceKey
} from '../../src/service-keys/application/service-key-repository.js'
import type { KeyOutReason, KeyUse } from '../../src/service-keys/application/service-key.js'

const NONE: KeyUsage = { requests: 0, botRequests: 0, inputTokens: 0, outputTokens: 0, costMicros: 0 }

/** The service's keys in memory, with the rules of their port. */
export class MemoryServiceKeys implements ServiceKeyRepository {
  readonly keys = new Map<string, StoredServiceKey>()
  readonly usage = new Map<string, KeyUsage>()
  readonly days = new Map<string, number>()

  add(key: StoredServiceKey): Promise<void> {
    this.keys.set(key.id, key)
    return Promise.resolve()
  }

  list(provider?: string): Promise<StoredServiceKey[]> {
    return Promise.resolve([...this.keys.values()].filter((key) => provider === undefined || key.provider === provider))
  }

  remove(id: string): Promise<boolean> {
    return Promise.resolve(this.keys.delete(id))
  }

  takeOut(id: string, reason: KeyOutReason, period: string): Promise<void> {
    const key = this.keys.get(id)
    if (key && (key.out?.reason !== 'withdrawn' || reason === 'withdrawn')) {
      this.keys.set(id, { ...key, out: { reason, period } })
    }
    return Promise.resolve()
  }

  putBack(id: string): Promise<boolean> {
    const key = this.keys.get(id)
    if (key === undefined) return Promise.resolve(false)
    this.keys.set(id, { ...key, out: undefined })
    return Promise.resolve(true)
  }

  reserve(id: string, period: string, cap: number, day = period, use: KeyUse = 'test'): Promise<boolean> {
    const used = this.of(id, period)
    if (used.requests >= cap) return Promise.resolve(false)
    this.days.set(`${id}/${day}`, (this.days.get(`${id}/${day}`) ?? 0) + 1)
    this.usage.set(`${id}/${period}`, {
      ...used,
      requests: used.requests + 1,
      botRequests: used.botRequests + (use === 'bots' ? 1 : 0)
    })
    return Promise.resolve(true)
  }

  spent(id: string, period: string, more: Omit<KeyUsage, 'requests' | 'botRequests'>): Promise<void> {
    const used = this.of(id, period)
    this.usage.set(`${id}/${period}`, {
      requests: used.requests,
      botRequests: used.botRequests,
      inputTokens: used.inputTokens + more.inputTokens,
      outputTokens: used.outputTokens + more.outputTokens,
      costMicros: used.costMicros + more.costMicros
    })
    return Promise.resolve()
  }

  usageOf(id: string, period: string): Promise<KeyUsage> {
    return Promise.resolve(this.of(id, period))
  }

  daysOf(id: string, since: string): Promise<{ day: string; requests: number }[]> {
    const days = [...this.days]
      .map(([key, requests]) => ({ owner: key.split('/')[0], day: key.split('/')[1] ?? '', requests }))
      .filter(({ owner, day }) => owner === id && day >= since)
    return Promise.resolve(
      days.map(({ day, requests }) => ({ day, requests })).sort((a, b) => a.day.localeCompare(b.day))
    )
  }

  ofOtherKeyPairs(currentKeyId: string, batch: number): Promise<StoredServiceKey[]> {
    return Promise.resolve([...this.keys.values()].filter((key) => key.keyId !== currentKeyId).slice(0, batch))
  }

  replaceRecord(id: string, record: string, keyId: string, previous: string): Promise<void> {
    const key = this.keys.get(id)
    if (key?.record === previous) this.keys.set(id, { ...key, record, keyId })
    return Promise.resolve()
  }

  private of(id: string, period: string): KeyUsage {
    return this.usage.get(`${id}/${period}`) ?? NONE
  }
}
