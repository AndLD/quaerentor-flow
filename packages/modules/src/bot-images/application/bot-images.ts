import { randomUUID } from 'node:crypto'
import {
  AVATAR_CONTENT_TYPE,
  AVATAR_FILE_NAME,
  BOT_IMAGE_FOLDER,
  BOT_IMAGE_SLOT,
  type BotImageSlot
} from '@quaerentor/contracts'
import type { Clock } from '@quaerentor/kernel'
import { avatarBytesOf, type FileStorage } from '../../accounts/index.js'
import type { BotImageKeys, BotImageStore } from './bot-image-store.js'

/** The token of `BotImages` among the providers. */
export const BOT_IMAGES = Symbol('BotImages')

/** Where a failure that changes nothing for the person is written down. */
export interface ImageWarnings {
  warn(message: string): void
}

/** The key of a new picture in the file storage, beside the avatars' folder. */
const keyOf = (id: string): string => `${BOT_IMAGE_FOLDER}/${id}.jpg`

/**
 * The pictures of the bots' public profiles (task 25.2): the image and the cover. They are checked as an avatar is, by the same code (a JPEG
 * of at most the size of an avatar; the web app draws it again on a canvas, so no data of the camera is sent), kept under a new key each time so
 * that no cache shows an old one, and the file that is replaced is deleted, as are those of a bot that is deleted. Throws an `ImageRefused`, or
 * a `FileStorageUnavailable` where the storage is not set or gives no answer.
 */
export class BotImages {
  constructor(
    private readonly files: FileStorage,
    private readonly store: BotImageStore,
    private readonly clock: Clock,
    private readonly warnings: ImageWarnings,
    private readonly newId: () => string = randomUUID
  ) {}

  /** Whether the service keeps files at all. */
  get available(): boolean {
    return this.files.keeps
  }

  /** Keeps a picture in a slot of a bot of the user, and deletes the file it replaces; false when the user has no such bot. */
  async set(userId: string, botId: string, slot: BotImageSlot, image: string): Promise<boolean> {
    const bytes = avatarBytesOf(image)
    const before = await this.store.keysOf(userId, botId)
    if (before === null) return false
    const key = keyOf(this.newId())
    await this.files.put(key, bytes, AVATAR_CONTENT_TYPE)
    await this.store.setKey(botId, slot, key, this.clock.now())
    await this.discard(before[slot])
    return true
  }

  /** Takes the picture of a slot away; false when the user has no such bot. */
  async remove(userId: string, botId: string, slot: BotImageSlot): Promise<boolean> {
    const before = await this.store.keysOf(userId, botId)
    if (before === null) return false
    if (before[slot] === null) return true
    await this.store.setKey(botId, slot, null, this.clock.now())
    await this.discard(before[slot])
    return true
  }

  /** Deletes the pictures of a bot that was deleted. */
  async discardOf(botId: string): Promise<void> {
    const keys = await this.store.clear(botId, this.clock.now())
    await Promise.all(Object.values(BOT_IMAGE_SLOT).map((slot) => this.discard(keys[slot])))
  }

  /** The bytes of the picture a name of the path stands for, or nothing when the name is no picture's or the file is not there. */
  async file(name: string): Promise<Uint8Array | null> {
    return AVATAR_FILE_NAME.test(name) ? this.files.get(`${BOT_IMAGE_FOLDER}/${name}`) : null
  }

  /** A file that stays costs a few kilobytes; a failure to delete it must not undo what the person did. */
  private async discard(key: BotImageKeys[BotImageSlot]): Promise<void> {
    if (key === null) return
    try {
      await this.files.delete(key)
    } catch (error) {
      this.warnings.warn(`A picture of a bot's profile that was replaced was not deleted: ${String(error)}`)
    }
  }
}
