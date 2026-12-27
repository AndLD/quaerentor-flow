import type { SharedBotNotice } from '@quaerentor/contracts'

export const SHARED_BOT_NOTICES = Symbol('SharedBotNotices')

/** The store of the editors' wish to be told what goes wrong with a bot shared with them. */
export interface SharedBotNoticeStore {
  /** The bots that the user is an editor of, whose access does not rest, of owners whose accounts are open; the newest share first. */
  editorOf(userId: string): Promise<readonly SharedBotNotice[]>
  /** Sets the wish for a bot the user is an editor of; the bot as it is now, or null when they are no editor of it. */
  set(userId: string, botId: string, trouble: boolean): Promise<SharedBotNotice | null>
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * What an editor of a bot shared with them is told of it (task 22.5): what goes wrong with the bot, as its owner is told, the same events and by the editor's own choices of
 * channels, and off at first. A viewer has no such choice, and what the notice says leaves out why (the owner's keys and channels are the owner's).
 */
export class SharedBotNotices {
  constructor(private readonly store: SharedBotNoticeStore) {}

  list(userId: string): Promise<readonly SharedBotNotice[]> {
    return this.store.editorOf(userId)
  }

  set(userId: string, botId: string, trouble: boolean): Promise<SharedBotNotice | null> {
    return UUID.test(botId) ? this.store.set(userId, botId, trouble) : Promise.resolve(null)
  }
}
