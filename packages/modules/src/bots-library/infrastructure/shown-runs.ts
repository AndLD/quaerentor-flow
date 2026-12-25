import { LAST_RUN_STATES, LAST_RUN_TRIGGERS, STAGE } from '@quaerentor/kernel'
import { Prisma } from '../../generated/prisma/client.js'
import type { Database } from '../../database/index.js'
import { fingerprintSql } from '../application/snapshot-content.js'
import { SNAPSHOT_STATUS } from '../application/bots-library-store.js'

/**
 * **Which runs the bots library may show** (I-199), as SQL: those made with settings that were published, that is, with a version of the bot's settings
 * whose fingerprint (what the public sees of them) is that of the public snapshot or of an earlier one since the bot was last published. A snapshot
 * that waits is not a published one. A run counts by the version its post was last written for, else by the one it started with.
 */
export const RUN_VERSION_SQL = Prisma.raw(
  `coalesce((r.stages->'${STAGE.Publishing}'->>'postVersion')::int, r.bot_version)`
)

const FINGERPRINT = Prisma.raw(fingerprintSql('v.configuration'))

/** The versions of the bots whose settings were published: a version whose fingerprint a public or an earlier snapshot of the bot holds, or `extra`. */
export const shownVersions = (botIds: readonly string[], extra: string | null): Prisma.Sql => Prisma.sql`
  select v.bot_id, v.version
  from bot_versions v
  where v.bot_id = any(${[...botIds]}::uuid[])
    and (
      ${FINGERPRINT} = ${extra}::text
      or exists (
        select 1 from bot_snapshots s
        where s.bot_id = v.bot_id and s.status in (${SNAPSHOT_STATUS.Public}, ${SNAPSHOT_STATUS.Earlier}) and s.fingerprint = ${FINGERPRINT}
      )
    )`

interface LastRunRow {
  readonly bot_id: string
  readonly at: Date
}

/**
 * The moment of the newest finished real run of each bot that was made with published settings (and with the settings `extra` stands for, which an
 * owner's preview adds); a bot with none is not in the map.
 */
export async function lastShownRuns(
  database: Pick<Database, '$queryRaw'>,
  botIds: readonly string[],
  extra: string | null = null
): Promise<ReadonlyMap<string, Date>> {
  if (botIds.length === 0) return new Map()
  const rows = await database.$queryRaw<LastRunRow[]>(Prisma.sql`
    with shown as (${shownVersions(botIds, extra)})
    select r.bot_id, max(r.created_at) as at
    from runs r
    join shown on shown.bot_id = r.bot_id and shown.version = ${RUN_VERSION_SQL}
    where r.bot_id = any(${[...botIds]}::uuid[]) and r.trigger = any(${[...LAST_RUN_TRIGGERS]}) and r.state = any(${[...LAST_RUN_STATES]})
    group by r.bot_id`)
  return new Map(rows.map(({ bot_id: id, at }) => [id, at]))
}
