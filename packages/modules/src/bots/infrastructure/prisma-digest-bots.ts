import { NETWORK } from '@quaerentor/contracts'
import type { Database } from '../../database/index.js'
import type { DigestBot, DigestBots } from '../application/digest-chats.js'

export class PrismaDigestBots implements DigestBots {
  constructor(private readonly database: Database) {}

  digestBots(): Promise<DigestBot[]> {
    // The newest configuration's destinations; a bot with none has no digest
    return this.database.$queryRaw<DigestBot[]>`
      select b.id as "botId", b.user_id as "userId", b.name, b.state, b.pause_reason as "pauseReason",
             (jsonb_array_length(v.configuration->'destinations') > 0 and not exists (
               select 1 from jsonb_array_elements(v.configuration->'destinations') d
               where d->>'network' <> ${NETWORK.Digest})) as "digestOnly",
             exists (select 1 from telegram_chats c where c.user_id = b.user_id) as "joined",
             (select count(*)::int from reader_bots rb join telegram_readers r on r.telegram_id = rb.telegram_id
               where rb.bot_id = b.id and r.state = 'active') as "readers"
      from bots b
      join bot_versions v on v.bot_id = b.id and v.version = b.version
      where b.deleted_at is null
        and (b.pause_reason = 'no_chat' or (
          jsonb_array_length(v.configuration->'destinations') > 0 and not exists (
            select 1 from jsonb_array_elements(v.configuration->'destinations') d
            where d->>'network' <> ${NETWORK.Digest})))`
  }

  async usersWithDigest(): Promise<string[]> {
    const rows = await this.database.$queryRaw<{ userId: string }[]>`
      select distinct b.user_id as "userId"
      from bots b
      join bot_versions v on v.bot_id = b.id and v.version = b.version
      cross join lateral jsonb_array_elements(v.configuration->'destinations') d
      where b.deleted_at is null and d->>'network' = ${NETWORK.Digest}`
    return rows.map(({ userId }) => userId)
  }
}
