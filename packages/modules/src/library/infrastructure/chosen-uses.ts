import type { Database } from '../../database/index.js'

/**
 * How many bots chose each entry of the library (I-206): the uses of bots that are not copies of a public bot (`bot_copies`). A copy takes its
 * original's sources and is the same person's choice once more, so the rule of three counts it no more than the original it came from.
 * A bot that was deleted chose nothing any more. An entry no bot chose is not in the map.
 */
export async function chosenUses(
  database: Pick<Database, '$queryRaw'>,
  entryIds: readonly string[]
): Promise<ReadonlyMap<string, number>> {
  if (entryIds.length === 0) return new Map()
  const rows = await database.$queryRaw<{ entryId: string; bots: number }[]>`
    select u.entry_id as "entryId", count(*)::int as bots
    from library_uses u
    where u.entry_id = any(${[...entryIds]}::uuid[])
      and exists (select 1 from bots b where b.id = u.bot_id and b.deleted_at is null)
      and not exists (select 1 from bot_copies c where c.copy_bot_id = u.bot_id)
    group by u.entry_id`
  return new Map(rows.map(({ entryId, bots }) => [entryId, bots]))
}
