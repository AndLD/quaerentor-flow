import type { ApiKeyProvider } from '@quaerentor/contracts'
import type { Database } from '../../database/index.js'
import type { KeyUsage, ServiceKeyRepository, StoredServiceKey } from '../application/service-key-repository.js'
import { KEY_OUT_REASON, KEY_USE, type KeyOutReason, type KeyUse } from '../application/service-key.js'

/** An id of the store; anything else names no key, and the store is not asked. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const NO_USAGE: KeyUsage = { requests: 0, botRequests: 0, inputTokens: 0, outputTokens: 0, costMicros: 0 }

interface KeyRow {
  readonly id: string
  readonly provider: string
  readonly label: string
  readonly record: string
  readonly hint: string
  readonly fingerprint: string
  readonly keyId: string
  readonly cap: number
  readonly inputPriceMicros: number
  readonly outputPriceMicros: number
  readonly requestPriceMicros: number
  readonly outReason: string | null
  readonly outPeriod: string | null
  readonly createdAt: Date
}

function storedOf(row: KeyRow): StoredServiceKey {
  const { id, label, record, hint, fingerprint, keyId, cap, outReason, outPeriod, createdAt } = row
  return {
    id,
    // Only this repository writes the columns, from the typed constants
    provider: row.provider as ApiKeyProvider,
    label,
    record,
    hint,
    fingerprint,
    keyId,
    cap,
    prices: {
      inputPerMillionTokens: row.inputPriceMicros,
      outputPerMillionTokens: row.outputPriceMicros,
      perRequest: row.requestPriceMicros
    },
    ...(outReason !== null && outPeriod !== null && { out: { reason: outReason as KeyOutReason, period: outPeriod } }),
    createdAt
  }
}

export class PrismaServiceKeyRepository implements ServiceKeyRepository {
  constructor(private readonly database: Database) {}

  async add({ prices, out, ...key }: StoredServiceKey): Promise<void> {
    await this.database.serviceKey.create({
      data: {
        ...key,
        inputPriceMicros: prices.inputPerMillionTokens,
        outputPriceMicros: prices.outputPerMillionTokens,
        requestPriceMicros: prices.perRequest,
        ...(out && { outReason: out.reason, outPeriod: out.period })
      }
    })
  }

  async list(provider?: ApiKeyProvider): Promise<StoredServiceKey[]> {
    const rows = await this.database.serviceKey.findMany({
      where: { provider },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }]
    })
    return rows.map(storedOf)
  }

  async remove(id: string): Promise<boolean> {
    if (!UUID.test(id)) return false
    return (await this.database.serviceKey.deleteMany({ where: { id } })).count > 0
  }

  async takeOut(id: string, reason: KeyOutReason, period: string): Promise<void> {
    // An admin's withdrawal holds: the late answer of a request in flight does not turn it into a spent key, which comes back by itself
    const holds = reason === KEY_OUT_REASON.Withdrawn ? {} : { NOT: { outReason: KEY_OUT_REASON.Withdrawn } }
    await this.database.serviceKey.updateMany({
      where: { id, OR: [{ outReason: null }, holds] },
      data: { outReason: reason, outPeriod: period }
    })
  }

  async putBack(id: string): Promise<boolean> {
    if (!UUID.test(id)) return false
    const changed = await this.database.serviceKey.updateMany({
      where: { id },
      data: { outReason: null, outPeriod: null }
    })
    return changed.count > 0
  }

  async reserve(id: string, period: string, cap: number, day: string, use: KeyUse = KEY_USE.Test): Promise<boolean> {
    if (cap < 1) return false
    const bots = use === KEY_USE.Bots ? 1 : 0
    // One statement: the row is locked while it is counted, so two requests at once never pass the cap, whoever asks
    const counted = await this.database.$executeRaw`
      insert into service_key_usage (service_key_id, period, requests, bot_requests) values (${id}::uuid, ${period}, 1, ${bots})
      on conflict (service_key_id, period) do update set
        requests = service_key_usage.requests + 1,
        bot_requests = service_key_usage.bot_requests + ${bots}
      where service_key_usage.requests < ${cap}`
    if (counted === 0) return false
    await this.database.$executeRaw`
      insert into service_key_days (service_key_id, day, requests, bot_requests) values (${id}::uuid, ${day}::date, 1, ${bots})
      on conflict (service_key_id, day) do update set
        requests = service_key_days.requests + 1,
        bot_requests = service_key_days.bot_requests + ${bots}`
    return true
  }

  async spent(
    id: string,
    period: string,
    { inputTokens, outputTokens, costMicros }: Omit<KeyUsage, 'requests' | 'botRequests'>,
    day: string
  ): Promise<void> {
    const data = {
      inputTokens: { increment: inputTokens },
      outputTokens: { increment: outputTokens },
      costMicros: { increment: costMicros }
    }
    await this.database.serviceKeyUsage.updateMany({ where: { keyId: id, period }, data })
    await this.database.serviceKeyDay.updateMany({ where: { keyId: id, day: new Date(day) }, data })
  }

  async daysOf(id: string, since: string): Promise<{ day: string; requests: number }[]> {
    const rows = await this.database.serviceKeyDay.findMany({
      where: { keyId: id, day: { gte: new Date(since) } },
      orderBy: { day: 'asc' }
    })
    return rows.map(({ day, requests }) => ({ day: day.toISOString().slice(0, 10), requests }))
  }

  async usageOf(id: string, period: string): Promise<KeyUsage> {
    const row = await this.database.serviceKeyUsage.findUnique({ where: { keyId_period: { keyId: id, period } } })
    if (row === null) return NO_USAGE
    const { requests, botRequests, inputTokens, outputTokens, costMicros } = row
    return { requests, botRequests, inputTokens, outputTokens, costMicros: Number(costMicros) }
  }

  async ofOtherKeyPairs(currentKeyId: string, batch: number): Promise<StoredServiceKey[]> {
    const rows = await this.database.serviceKey.findMany({ where: { keyId: { not: currentKeyId } }, take: batch })
    return rows.map(storedOf)
  }

  async replaceRecord(id: string, record: string, keyId: string, previous: string): Promise<void> {
    await this.database.serviceKey.updateMany({ where: { id, record: previous }, data: { record, keyId } })
  }
}
