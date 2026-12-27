import { BOT_IMAGE_SLOT, type BotImageSlot, VERSION_AUTHOR } from '@quaerentor/contracts'
import { appendVersion, holdBot } from '../../bot-versions/index.js'
import type { Database } from '../../database/index.js'
import type { BotImageKeys, BotImageStore } from '../application/bot-image-store.js'
import { unusedImageKeys } from './unused-image-keys.js'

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
        ? { imageKey: key, updatedAt: at }
        : // A cover is an image or a colour, never both
          { coverImageKey: key, ...(key !== null && { coverColor: null }), updatedAt: at }
    await this.database.$transaction(async (transaction) => {
      const held = await holdBot(transaction, botId)
      // A bot that is not there has no profile to put a picture in
      if (held === null) return
      const before = await transaction.botProfile.findUnique({
        where: { botId },
        select: { imageKey: true, coverImageKey: true }
      })
      await transaction.botProfile.upsert({
        where: { botId },
        create: { botId, ...data, createdAt: at },
        update: data
      })
      // A new picture or cover is a change of what the public page shows: a version of the bot, made by its user (I-202)
      // A cover is an image or a colour, never both: a new cover image differs from the one before, as it does from a colour
      const changed =
        slot === BOT_IMAGE_SLOT.Image ? (before?.imageKey ?? null) !== key : (before?.coverImageKey ?? null) !== key
      if (!held.deleted && changed) {
        await appendVersion(transaction, botId, held, {
          author: VERSION_AUTHOR.User,
          authorUserId: held.userId,
          at,
          profileChanged: true
        })
      }
    })
  }

  async clear(botId: string, at: Date): Promise<readonly string[]> {
    // Read and deleted together, so that a snapshot made meanwhile is not left behind with the pictures of a bot that is gone
    return this.database.$transaction(async (transaction) => {
      const profile = await transaction.botProfile.findUnique({
        where: { botId },
        select: { imageKey: true, coverImageKey: true, snapshots: { select: { imageKey: true, coverImageKey: true } } }
      })
      if (profile === null) return []
      await transaction.botSnapshot.deleteMany({ where: { botId } })
      await transaction.botProfile.update({
        where: { botId },
        data: { imageKey: null, coverImageKey: null, updatedAt: at }
      })
      return [profile, ...profile.snapshots]
        .flatMap(({ imageKey, coverImageKey }) => [imageKey, coverImageKey])
        .filter((key) => key !== null)
    })
  }

  unused(keys: readonly string[]): Promise<string[]> {
    return unusedImageKeys(this.database, keys)
  }
}
