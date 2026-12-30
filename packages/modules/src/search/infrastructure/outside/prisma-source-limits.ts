import type { Database } from '../../../database/index.js'
import type { LimitSettings } from '../../application/outside-limits.js'
import type { SourceLimit } from '../../domain/outside-limit.js'
import { boundedTries } from '../../domain/outside-tries.js'

/** The limits that the admins set, in the store: a row for each source whose limit differs from the default of the code, or is switched off. */
export class PrismaSourceLimits implements LimitSettings {
  constructor(private readonly database: Database) {}

  async all(): Promise<ReadonlyMap<string, SourceLimit>> {
    const rows = await this.database.outsideSourceLimit.findMany()
    return new Map(
      rows.map((row) => [
        row.source,
        {
          pause:
            row.pauseFromMs === null || row.pauseToMs === null
              ? null
              : { fromMs: row.pauseFromMs, toMs: row.pauseToMs },
          perMinute: row.perMinute,
          perHour: row.perHour,
          atOnce: row.atOnce,
          tries: boundedTries(row.tries)
        }
      ])
    )
  }

  async set(source: string, limit: SourceLimit, at: Date): Promise<void> {
    const data = {
      pauseFromMs: limit.pause?.fromMs ?? null,
      pauseToMs: limit.pause?.toMs ?? null,
      perMinute: limit.perMinute,
      perHour: limit.perHour,
      atOnce: limit.atOnce,
      tries: limit.tries,
      updatedAt: at
    }
    await this.database.outsideSourceLimit.upsert({ where: { source }, create: { source, ...data }, update: data })
  }

  async remove(source: string): Promise<boolean> {
    return (await this.database.outsideSourceLimit.deleteMany({ where: { source } })).count > 0
  }
}
