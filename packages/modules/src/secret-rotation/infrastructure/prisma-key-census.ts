import type { Database } from '../../database/index.js'
import type { KeyCensus, KeyCount } from '../application/secret-rotation.js'

/** The records of the tables that hold the envelopes of record 0008, counted by the key pair they name, in one statement. */
export class PrismaKeyCensus implements KeyCensus {
  constructor(private readonly database: Database) {}

  async count(): Promise<readonly KeyCount[]> {
    const rows = await this.database.$queryRaw<KeyCount[]>`
      select store, key_id as "keyId", records::int as records from (
        select 'user_api_keys' as store, key_id, count(*) as records from user_api_keys group by key_id
        union all select 'bot_api_keys', key_id, count(*) from bot_api_keys group by key_id
        union all select 'bot_secrets', key_id, count(*) from bot_secrets group by key_id
        union all select 'request_secrets', key_id, count(*) from request_secrets group by key_id
        union all select 'user_telegram_bots', key_id, count(*) from user_telegram_bots group by key_id
        union all select 'service_keys', key_id, count(*) from service_keys group by key_id
        union all select 'outside_fetchers', split_part(sealed_secret, '.', 3), count(*) from outside_fetchers group by split_part(sealed_secret, '.', 3)
      ) as census
      order by store, key_id`
    return rows
  }
}
