import { LAST_RUN_STATES, LAST_RUN_TRIGGERS, STAGE } from '@quaerentor/kernel'
import { Prisma } from '../../generated/prisma/client.js'
import type { Database } from '../../database/index.js'
import { fingerprintSql } from '../application/snapshot-content.js'
import { SNAPSHOT_STATUS } from '../application/bots-library-store.js'

/**
 * **Which runs the bots library may show** (I-199), as SQL: those made with settings that were published, that is, with a version of the bot's settings
 * whose fingerprint (what the public sees of them) is that of the public snapshot or of an earlier one since the bot was last published. A snapshot
 * that waits is not a published one. A run counts only when the version it started with is published and, when its post was written again for another version (a
 * resend keeps the stories of the first and takes the settings of the second), that one too.
 */
const POST_VERSION_AT = `(r.stages->'${STAGE.Publishing}'->'postVersion')`
/** Only a whole number is a version: any other value that is not a number is none, and a number that is not whole names no version. */
const POST_VERSION = `(case when jsonb_typeof${POST_VERSION_AT} = 'number' then (case when ${POST_VERSION_AT}::text ~ '^[0-9]{1,9}$' then ${POST_VERSION_AT}::text::int else -1 end) end)`

/** Whether run `r` was made with published settings, by a CTE `shown` of `shownVersions`. */
export const RUN_IS_SHOWN_SQL = Prisma.raw(`(
  exists (select 1 from shown where shown.bot_id = r.bot_id and shown.version = r.bot_version)
  and (${POST_VERSION} is null or exists (select 1 from shown where shown.bot_id = r.bot_id and shown.version = ${POST_VERSION}))
)`)

/** The version the post of a run was last written again for, as SQL. */
export const POST_VERSION_SQL = Prisma.raw(POST_VERSION)

const FINGERPRINT = Prisma.raw(fingerprintSql('v.configuration', 'v.sources'))

/** The versions of the bots whose settings were published: a version whose fingerprint a public or an earlier snapshot of the bot holds, or `extra`. */
export const shownVersions = (botIds: readonly string[], extra: string | null): Prisma.Sql => Prisma.sql`
  select p.bot_id, p.version
  from (
    -- The fingerprint is made once for each version: the bot may have a thousand of them, and the public page reads them all (I-209)
    select v.bot_id, v.version, ${FINGERPRINT} as fingerprint
    from bot_versions v
    where v.bot_id = any(${[...botIds]}::uuid[])
    offset 0
  ) p
  where p.fingerprint = ${extra}::text
    or exists (
      select 1 from bot_snapshots s
      where s.bot_id = p.bot_id and s.status in (${SNAPSHOT_STATUS.Public}, ${SNAPSHOT_STATUS.Earlier}) and s.fingerprint = p.fingerprint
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
    where ${RUN_IS_SHOWN_SQL} and r.bot_id = any(${[...botIds]}::uuid[]) and r.trigger = any(${[...LAST_RUN_TRIGGERS]}) and r.state = any(${[...LAST_RUN_STATES]})
    group by r.bot_id`)
  return new Map(rows.map(({ bot_id: id, at }) => [id, at]))
}
