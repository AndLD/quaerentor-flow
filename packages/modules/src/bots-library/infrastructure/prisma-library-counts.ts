import type { Database } from '../../database/index.js'
import type { LibraryCount, LibraryCounts } from '../application/bots-library-store.js'

interface CountRow {
  readonly bot_id: string
  readonly likes: bigint
  readonly copies: bigint
  readonly copiers: bigint
  readonly presses: bigint
}

/**
 * The counts of the likes and the copies of bots (task 25.1), one query for any number of bots. A like or a copy that its own user made of
 * their own bot counts in none; one of an erased account is gone with it (the keys cascade), and a bot that does not exist or was deleted
 * has zeros. The tables are empty until the likes (25.5) and the copies (25.6) write them.
 */
export class PrismaLibraryCounts implements LibraryCounts {
  constructor(private readonly database: Database) {}

  async of(botIds: readonly string[]): Promise<ReadonlyMap<string, LibraryCount>> {
    const counts = new Map<string, LibraryCount>(
      botIds.map((id) => [id, { likes: 0, copies: 0, copiers: 0, presses: 0 }])
    )
    if (botIds.length === 0) return counts
    const rows = await this.database.$queryRaw<CountRow[]>`
      select b.id as bot_id,
        (select count(*) from bot_likes l where l.bot_id = b.id and l.user_id <> b.user_id) as likes,
        (select count(*) from bot_copies c where c.source_bot_id = b.id and c.user_id <> b.user_id) as copies,
        (select count(distinct c.user_id) from bot_copies c where c.source_bot_id = b.id and c.user_id <> b.user_id) as copiers,
        (select coalesce(sum(p.presses), 0) from bot_channel_presses p where p.bot_id = b.id) as presses
      from bots b
      where b.id = any(${[...botIds]}::uuid[]) and b.deleted_at is null`
    for (const row of rows) {
      counts.set(row.bot_id, {
        likes: Number(row.likes),
        copies: Number(row.copies),
        copiers: Number(row.copiers),
        presses: Number(row.presses)
      })
    }
    return counts
  }
}
