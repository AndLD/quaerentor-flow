import { BOT_IMAGE_SLOT, type BotImageSlot } from '@quaerentor/contracts'
import type { Database } from '../../database/index.js'
import type { BotImageKeys, BotImageStore } from '../application/bot-image-store.js'

/** The keys of the pictures, in the table of the bots' profiles. */
export class PrismaBotImageStore implements BotImageStore {
  constructor(private readonly database: Database) {}

  async keysOf(userId: string, botId: string): Promise<BotImageKeys | null> {
    const bot = await this.database.bot.findFirst({
      where: { id: botId, userId, deletedAt: null },
      select: { profile: { select: { imageKey: true, coverImageKey: true } } }
    })
    return bot === null ? null : { image: bot.profile?.imageKey ?? null, cover: bot.profile?.coverImageKey ?? null }
  }

  async setKey(botId: string, slot: BotImageSlot, key: string | null, at: Date): Promise<void> {
    const data =
      slot === BOT_IMAGE_SLOT.Image
        ? { imageKey: key, editedAt: at, updatedAt: at }
        : // A cover is an image or a colour, never both
          { coverImageKey: key, ...(key !== null && { coverColor: null }), editedAt: at, updatedAt: at }
    await this.database.botProfile.upsert({
      where: { botId },
      create: { botId, ...data, createdAt: at },
      update: data
    })
  }

  async clear(botId: string, at: Date): Promise<BotImageKeys> {
    const profile = await this.database.botProfile.findUnique({
      where: { botId },
      select: { imageKey: true, coverImageKey: true }
    })
    if (profile === null) return { image: null, cover: null }
    await this.database.botProfile.update({
      where: { botId },
      data: { imageKey: null, coverImageKey: null, editedAt: at, updatedAt: at }
    })
    return { image: profile.imageKey, cover: profile.coverImageKey }
  }
}
