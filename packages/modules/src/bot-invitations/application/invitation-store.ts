import type { HandoverKeeps } from '@quaerentor/contracts'
import { BOT_ACCESS, type GuestAccess, guestAccessOf } from '../../bot-access/index.js'

/** What an invitation gives: the access of a guest, or the bot itself (the offer to hand a bot over, task 22.6). */
export type InvitationAccess = GuestAccess | typeof BOT_ACCESS.Owner

/** The access of a stored invitation: the bot itself, or the guest's. */
export const invitationAccessOf = (stored: string): InvitationAccess =>
  stored === BOT_ACCESS.Owner ? BOT_ACCESS.Owner : guestAccessOf(stored)

/** What the owner stays as after a handover, as it is stored: anything that is none of the three is the least, no access. */
export const handoverKeepsOf = (stored: string | null): HandoverKeeps =>
  stored === 'manager' || stored === 'editor' || stored === 'viewer' ? stored : 'none'

/** What an invitation says the owner stays as: none for an invitation to a guest, which says nothing of it. */
export const keepsOf = (stored: string | null): HandoverKeeps | null =>
  stored === null ? null : handoverKeepsOf(stored)

/** An invitation as it is kept: the address in lower case, and the clock, which stops while the invited account waits for an admin. */
export interface StoredInvitation {
  readonly id: string
  readonly botId: string
  readonly invitedBy: string
  readonly email: string
  readonly access: InvitationAccess
  /** For the offer to hand the bot over: what the owner stays as; none for an invitation to a guest. */
  readonly keeps: HandoverKeeps | null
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
  /** Since when the access rests because the owner has more guests than their plan allows; none while it holds. */
  readonly restsSince: Date | null
}

/** An invitation that ran out of its days for its owner, and has not been told to them. */
export interface ExpiredInvitation {
  readonly id: string
  readonly botId: string
  readonly botName: string
  readonly invitedBy: string
  readonly email: string
  readonly access: InvitationAccess
}

/** How the making of an invitation ended: made, or why not. */
/** `NotOwner`: the user who invites no longer owns the bot (it was handed over while the invitation waited for its turn). */
export const REPLACED = { Made: 'made', DayUsed: 'day-used', NoRoom: 'no-room', NotOwner: 'not-owner' } as const
export type Replaced = (typeof REPLACED)[keyof typeof REPLACED]

/** How the accepting of an invitation ended: the access is the person's, the invitation had ended meanwhile, or the bot has no room for another guest. */
export const ACCEPTED = { Accepted: 'accepted', Ended: 'ended', NoRoom: 'no-room' } as const
export type Accepted = (typeof ACCEPTED)[keyof typeof ACCEPTED]

/** A guest of a bot of an owner, as the owner's limit of guests is applied to them: the oldest keep the access. */
export interface OwnedGuest {
  readonly botId: string
  readonly botName: string
  readonly userId: string
  readonly access: GuestAccess
  readonly restsSince: Date | null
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
   * `limit` since `since`, or the bot already has `room` people (its guests, and the invitations that wait for the owner, those made after `seenAfter`, that
   * to this address apart): nothing is kept then. The checks and the keeping are one step under a lock of the user and one of the bot, so that parallel
   * requests cannot pass them together.
   */
  replace(
    invitation: StoredInvitation,
    sendId: string,
    since: Date,
    limit: number,
    room: { readonly people: number; readonly seenAfter: Date }
  ): Promise<Replaced>
  find(id: string): Promise<InvitationView | null>
  /** The invitations of a bot that have not ended. */
  ofBot(botId: string, now: Date): Promise<readonly StoredInvitation[]>
  /** The invitations to an address that have not ended, for bots that are open, of owners the user has not refused. */
  forEmail(email: string, userId: string, now: Date): Promise<readonly InvitationView[]>
  /** Ends an invitation, erasing its address; false when there is none. */
  remove(id: string, botId?: string): Promise<boolean>
  /** Lets the clock of an invitation run again, ending later by what it was held. */
  resume(id: string, expiresAt: Date): Promise<void>
  /**
   * Ends the invitation and gives the user the access in one step, unless the invitation was ended meanwhile, or the bot has `guests` already (the invitation
   * waits then, and nothing is told to the owner).
   */
  accept(invitation: StoredInvitation, userId: string, at: Date, guests: number): Promise<Accepted>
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
  /** Changes the access of a guest that there is, and takes back an editor's wish to be told of trouble when the access is the viewer's; false when the user is no guest of the bot. */
  setGuestAccess(botId: string, userId: string, access: GuestAccess, at: Date): Promise<boolean>
  /** The owner's name, the bot's name, for the answers told to the owner and the guest. */
  botNames(botId: string): Promise<{ readonly botName: string; readonly ownerId: string } | null>
  // The guests above an owner's limit rest
  /** The owners who have a guest on a bot that is not deleted. */
  ownersWithGuests(): Promise<readonly string[]>
  /** The guests of the owner's bots that are not deleted, each bot's oldest first. */
  guestsOfOwner(ownerId: string): Promise<readonly OwnedGuest[]>
  /** Lets the access of the guest rest; false when it rested already. */
  markResting(botId: string, userId: string, at: Date): Promise<boolean>
  /** Gives the access of the guest back; false when it did not rest. */
  markRoom(botId: string, userId: string): Promise<boolean>
  // The upkeep of the hourly maintenance
  /** Holds the clock of the invitations whose account waits; how many. */
  holdWaiting(now: Date): Promise<number>
  /** Lets run the clocks of those whose account does not wait any more; how many. */
  releaseAdmitted(now: Date): Promise<number>
  /** Ends the invitations that ran out, those made before `madeBefore` whatever the clock says, and those of a deleted bot; how many. */
  endOld(now: Date, madeBefore: Date): Promise<number>
  /**
   * The invitations whose days ran out for their owner (from the day they were made) that the owner was not told of yet, marked as told in the same step; the
   * owner learns nothing of whether the address has an account, since the day is the same for each.
   */
  claimExpired(now: Date, days: number): Promise<readonly ExpiredInvitation[]>
  /** Forgets the sends counted before the time. */
  pruneSends(before: Date): Promise<number>
}
