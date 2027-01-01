import type { Database } from '../../database/index.js'
import type { ChannelPressStore } from '../application/channel-join.js'

/** The presses of the buttons of the channels of public bots: a number for each channel and day (I-243). */
export class PrismaChannelPresses implements ChannelPressStore {
  constructor(private readonly database: Database) {}

  async count(botId: string, destinationId: string, day: string): Promise<void> {
    await this.database.$executeRaw`
      insert into bot_channel_presses (bot_id, destination_id, day, presses)
      values (${botId}::uuid, ${destinationId}, ${day}::date, 1)
      on conflict (bot_id, destination_id, day) do update set presses = bot_channel_presses.presses + 1`
  }
}
