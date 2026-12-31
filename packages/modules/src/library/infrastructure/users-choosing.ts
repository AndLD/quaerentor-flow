import type { Database } from '../../database/index.js'

/**
 * How many different users chose each entry of the library (I-206): the owners of the bots that use it, a bot that is a copy of a public bot
 * (`bot_copies`) or was deleted not counted. A copy took what its original chose, and a user who makes several bots, or duplicates one of theirs,
 * is one choice. A source that the service gave a bot at its start (28.9) is no choice either. An entry no user chose is not in the map.
 */
export async function usersChoosing(
  database: Pick<Database, '$queryRaw'>,
  entryIds: readonly string[]
): Promise<ReadonlyMap<string, number>> {
  if (entryIds.length === 0) return new Map()
  const rows = await database.$queryRaw<{ entryId: string; users: number }[]>`
    select u.entry_id as "entryId", count(distinct b.user_id)::int as users
    from library_uses u
    join bots b on b.id = u.bot_id and b.deleted_at is null
    where u.entry_id = any(${[...entryIds]}::uuid[])
      and not u.starter
      and not exists (select 1 from bot_copies c where c.copy_bot_id = u.bot_id)
    group by u.entry_id`
  return new Map(rows.map(({ entryId, users }) => [entryId, users]))
}
