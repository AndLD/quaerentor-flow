import type { Database } from '../../database/index.js'
import type { ChannelHolder, ChannelHolders } from '../application/channel-holders.js'

export class PrismaChannelHolders implements ChannelHolders {
  constructor(private readonly database: Database) {}

  holding(chats: readonly string[]): Promise<ChannelHolder[]> {
    const wanted = chats.map((chat) => chat.toLowerCase())
    // The newest configuration's destinations, matched without their topic and without regard to the case of a @username
    return this.database.$queryRaw<ChannelHolder[]>`
      select b.user_id as "userId", b.id as "botId", b.name as "botName",
             d.destination->>'id' as "destinationId", d.destination->>'channel' as "channel"
      from bots b
      join bot_versions v on v.bot_id = b.id and v.version = b.version
      cross join lateral jsonb_array_elements(v.configuration->'destinations') as d(destination)
      join bot_secrets s on s.bot_id = b.id and s.destination_id = d.destination->>'id'
      where b.deleted_at is null and lower(split_part(d.destination->>'channel', '/', 1)) = any(${wanted})`
  }
}
