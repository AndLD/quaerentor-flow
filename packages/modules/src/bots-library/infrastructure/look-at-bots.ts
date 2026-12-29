import type { Database } from '../../database/index.js'
import type { Prisma } from '../../generated/prisma/client.js'
import { SNAPSHOT_STATUS } from '../application/bots-library-store.js'

/**
 * An admin who gives a bot a place has looked at the bot as it is, so it is marked by what its user changes after this (I-208). A mark that stands is kept,
 * since the admin did not read the change by giving a place; a bot that was never looked at (a place given by an older version) starts now.
 */
export async function lookAtBots(
  client: Database | Prisma.TransactionClient,
  botIds: readonly string[],
  at: Date
): Promise<void> {
  if (botIds.length === 0) return
  await client.$executeRaw`
    update bot_profiles p set looked_at = ${at}, change_told_at = null
    where p.bot_id = any(${[...botIds]}::uuid[])
      and (p.looked_at is null
        or not exists (select 1 from bot_snapshots s where s.bot_id = p.bot_id and s.status = ${SNAPSHOT_STATUS.Public} and s.made_at > p.looked_at))`
}
