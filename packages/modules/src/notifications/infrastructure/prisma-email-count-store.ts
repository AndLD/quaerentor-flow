import type { Database } from '../../database/index.js'
import type { EmailCountStore, StoredEmailCount } from '../application/email-counts.js'

const dateOf = (day: string): Date => new Date(`${day}T00:00:00.000Z`)

export class PrismaEmailCountStore implements EmailCountStore {
  constructor(private readonly database: Database) {}

  async add(
    day: string,
    provider: string,
    kind: string,
    { sent = 0, bounced = 0, complained = 0 }: { sent?: number; bounced?: number; complained?: number }
  ): Promise<void> {
    await this.database.emailCount.upsert({
      where: { day_provider_kind: { day: dateOf(day), provider, kind } },
      create: { day: dateOf(day), provider, kind, sent, bounced, complained },
      update: { sent: { increment: sent }, bounced: { increment: bounced }, complained: { increment: complained } }
    })
  }

  async sentBetween(provider: string, from: string, until: string): Promise<number> {
    const { _sum } = await this.database.emailCount.aggregate({
      where: { provider, day: { gte: dateOf(from), lt: dateOf(until) } },
      _sum: { sent: true }
    })
    return _sum.sent ?? 0
  }

  async since(day: string): Promise<readonly StoredEmailCount[]> {
    const rows = await this.database.emailCount.findMany({
      where: { day: { gte: dateOf(day) } },
      orderBy: [{ day: 'asc' }, { kind: 'asc' }]
    })
    return rows.map(({ day: at, ...rest }) => ({ day: at.toISOString().slice(0, 10), ...rest }))
  }
}
