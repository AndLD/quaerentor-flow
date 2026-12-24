import type { BotImageSlot } from '@quaerentor/contracts'

/** The keys of the two pictures of a bot's profile in the file storage. */
export interface BotImageKeys {
  readonly image: string | null
  readonly cover: string | null
}

/** The keys of the pictures of the bots' profiles, which the files of the storage are named by. */
export interface BotImageStore {
  /** The keys of a bot of the user that is not deleted; nothing for a bot of another user or one the user deleted. */
  keysOf(userId: string, botId: string): Promise<BotImageKeys | null>
  /** Keeps the key of a slot, made with a profile if the bot had none; a cover image takes the place of a cover colour. */
  setKey(botId: string, slot: BotImageSlot, key: string | null, at: Date): Promise<void>
  /** Takes the keys of a bot's pictures out of its profile, and gives them; for a bot that is deleted. */
  clear(botId: string, at: Date): Promise<BotImageKeys>
}
