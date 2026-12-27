import type { GuestAccess } from '../../bot-access/index.js'

/** An invitation as it is kept: the address in lower case, and the clock, which stops while the invited account waits for an admin. */
export interface StoredInvitation {
  readonly id: string
  readonly botId: string
  readonly invitedBy: string
  readonly email: string
  readonly access: GuestAccess
  readonly createdAt: Date
  readonly expiresAt: Date
  readonly pausedAt: Date | null
}

/** An invitation with the bot and the owner it is of. */
export interface InvitationView extends StoredInvitation {
  readonly botName: string
  /** The bot is deleted, or its owner is blocked or being deleted: nobody can accept an invitation to it. */
  readonly botClosed: boolean
  readonly ownerName: string | null
  readonly ownerEmail: string | null
  readonly ownerLanguage: string
}

/** What the service knows of an account when it matches an email to it. */
export interface InvitedAccount {
  readonly id: string
  readonly email: string | null
  readonly emailConfirmed: boolean
  readonly name: string | null
  readonly language: string
  /** Active, waiting or blocked. */
  readonly access: string
}

/** A guest of a bot, as the owner's list needs them. */
export interface GuestRow {
  readonly userId: string
  readonly name: string | null
  readonly email: string | null
  readonly access: GuestAccess
  readonly since: Date
}

/** What the cabinet's pages need to tell a person what they are to a bot: its owner, its guests, and who saved its settings last. */
export interface BotSharingRow {
  readonly ownerName: string | null
  readonly ownerEmail: string | null
  readonly guests: number
  readonly lastSaved: {
    readonly version: number
    readonly author: string
    /** Whether the version was written by a person: it names the user. */
    readonly userId: string | null
    readonly name: string | null
    readonly email: string | null
    readonly at: Date
  } | null
}

/** A bot shared with a user, with its owner. */
export interface SharedBotRow {
  readonly id: string
  readonly name: string
  readonly state: string
  readonly pauseReason: string | null
  readonly version: number
  readonly updatedAt: Date
  readonly access: GuestAccess
  readonly ownerName: string | null
  readonly ownerEmail: string | null
}

/** The store of the invitations. */
export interface InvitationStore {
  /**
   * Keeps the invitation in the place of the bot's invitation to that address, if any, and counts it among the user's sends, unless the user has sent
   * `limit` since `since` (false then, nothing kept). The check and the keeping are one step under a lock of the user, so that parallel requests cannot pass it together.
   */
  replace(invitation: StoredInvitation, sendId: string, since: Date, limit: number): Promise<boolean>
  find(id: string): Promise<InvitationView | null>
  /** The invitations of a bot that have not ended. */
  ofBot(botId: string, now: Date): Promise<readonly StoredInvitation[]>
  /** The invitations to an address that have not ended, for bots that are open, of owners the user has not refused. */
  forEmail(email: string, userId: string, now: Date): Promise<readonly InvitationView[]>
  /** Ends an invitation, erasing its address; false when there is none. */
  remove(id: string, botId?: string): Promise<boolean>
  /** Lets the clock of an invitation run again, ending later by what it was held. */
  resume(id: string, expiresAt: Date): Promise<void>
  /** Ends the invitation and gives the user the access in one step; false when the invitation was ended meanwhile. */
  accept(invitation: StoredInvitation, userId: string, at: Date): Promise<boolean>
  refuseOwner(userId: string, ownerId: string, at: Date): Promise<void>
  refusesOwner(userId: string, ownerId: string): Promise<boolean>
  account(userId: string): Promise<InvitedAccount | null>
  /** The account with this address, the confirmed one first. */
  accountOfEmail(email: string): Promise<InvitedAccount | null>
  guests(botId: string): Promise<readonly GuestRow[]>
  guest(botId: string, userId: string): Promise<GuestRow | null>
  /** The owner, the guest count and the newest version's author of a bot that is not deleted; none for a bot that is gone. */
  sharingOf(botId: string): Promise<BotSharingRow | null>
  /** The bots of other users that are open to this user as a guest, the newest first. */
  sharedWith(userId: string): Promise<readonly SharedBotRow[]>
  /** How many guests each of the owner's bots has; a bot with none is left out. */
  guestCounts(ownerId: string): Promise<ReadonlyMap<string, number>>
  /** Changes the access of a guest that there is; false when the user is no guest of the bot. */
  setGuestAccess(botId: string, userId: string, access: GuestAccess, at: Date): Promise<boolean>
  /** The owner's name, the bot's name, for the answers told to the owner and the guest. */
  botNames(botId: string): Promise<{ readonly botName: string; readonly ownerId: string } | null>
  // The upkeep of the hourly maintenance
  /** Holds the clock of the invitations whose account waits; how many. */
  holdWaiting(now: Date): Promise<number>
  /** Lets run the clocks of those whose account does not wait any more; how many. */
  releaseAdmitted(now: Date): Promise<number>
  /** Ends the invitations that ran out, those made before `madeBefore` whatever the clock says, and those of a deleted bot; how many. */
  endOld(now: Date, madeBefore: Date): Promise<number>
  /** Forgets the sends counted before the time. */
  pruneSends(before: Date): Promise<number>
}
