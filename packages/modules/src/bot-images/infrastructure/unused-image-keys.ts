import { Prisma } from '../../generated/prisma/client.js'
import type { Database } from '../../database/index.js'

/** What a query of the store can be asked in: the database or a transaction of it. */
type Queryable = Pick<Database, '$queryRaw'> | Pick<Prisma.TransactionClient, '$queryRaw'>

/**
 * Which of the keys of the bots' pictures no profile and no snapshot shows (I-199): a file is kept while a bot's profile holds it, or while the snapshot
 * that everyone reads, or the one that waits for an admin, shows it, and is deleted when none does.
 */
export async function unusedImageKeys(database: Queryable, keys: readonly string[]): Promise<string[]> {
  const wanted = [...new Set(keys)]
  if (wanted.length === 0) return []
  const used = await database.$queryRaw<{ key: string }[]>(Prisma.sql`
    select image_key as key from bot_profiles where image_key = any(${wanted})
    union select cover_image_key from bot_profiles where cover_image_key = any(${wanted})
    union select image_key from bot_snapshots where status in ('public', 'waiting') and image_key = any(${wanted})
    union select cover_image_key from bot_snapshots where status in ('public', 'waiting') and cover_image_key = any(${wanted})`)
  const kept = new Set(used.map(({ key }) => key))
  return wanted.filter((key) => !kept.has(key))
}
