import type { AdminGuest, AdminSharedBot } from '@quaerentor/contracts'

export const ADMIN_GUESTS = Symbol('AdminGuests')

/** The store of the guests that the admin area reads. */
export interface AdminGuestStore {
  /** The guests of a bot that is not deleted, oldest first; nothing for a bot that is not there. */
  guestsOf(botId: string): Promise<readonly AdminGuest[] | null>
  /** The bots of other users that are shared with the user, newest first; nothing for a user who is not there. */
  sharedWith(userId: string): Promise<readonly AdminSharedBot[] | null>
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * The guests of a bot, and the bots shared with a user, in the admin area (task 22.5): a look at both and one action, to end an access. The access ends as the
 * owner would end it, and the guest is told so; the admin's own request is audited by the controller.
 */
export class AdminGuests {
  constructor(
    private readonly store: AdminGuestStore,
    /** Ends the access of a guest of a bot and tells them; false when they were none. */
    private readonly end: (botId: string, userId: string) => Promise<boolean>
  ) {}

  guestsOf(botId: string): Promise<readonly AdminGuest[] | null> {
    return UUID.test(botId) ? this.store.guestsOf(botId) : Promise.resolve(null)
  }

  sharedWith(userId: string): Promise<readonly AdminSharedBot[] | null> {
    return UUID.test(userId) ? this.store.sharedWith(userId) : Promise.resolve(null)
  }

  endAccess(botId: string, userId: string): Promise<boolean> {
    return UUID.test(botId) && UUID.test(userId) ? this.end(botId, userId) : Promise.resolve(false)
  }
}
