import type { AcceptedLegal, BotState, PauseReason, PublishRight, UserTag } from '@quaerentor/contracts'
import type { UserAccess } from '../../accounts/index.js'

/** A user as the admin area reads them. */
export interface AdminUserRecord {
  readonly id: string
  readonly email: string | null
  readonly name: string | null
  readonly access: UserAccess
  readonly plan: string
  /** Whether the user holds a role of the admin area. */
  readonly admin: boolean
  /** The tags the admins put on the user (task 13.20), by title. */
  readonly tags: readonly UserTag[]
  readonly createdAt: Date
}

/** A bot of a user, as their page in the admin area lists it. */
export interface AdminBotRecord {
  readonly id: string
  readonly name: string
  readonly state: BotState
  readonly pauseReason?: PauseReason
  readonly updatedAt: Date
}

/** The place in the list after which a page begins. */
export interface UserPosition {
  readonly createdAt: Date
  readonly id: string
}

/** The store the admin area reads and changes users in. */
export interface UserAdminStore {
  /**
   * The users that match the search (any when it is empty) and hold every tag of `tags` (any when it is empty), the newest first, `size` of them
   * after a position.
   */
  page(
    search: string,
    after: UserPosition | null,
    size: number,
    tags?: readonly string[]
  ): Promise<readonly AdminUserRecord[]>
  /** A user with their bots that are not deleted, the newest first; nothing when there is no such user. */
  find(userId: string): Promise<{
    readonly user: AdminUserRecord
    readonly bots: readonly AdminBotRecord[]
    /** An admin closed the test mode for the user. */
    readonly testClosed: boolean
    /** An admin put the user's bots on the service's keys (task 13.21). */
    readonly serviceKeys: boolean
    /** The account's time zone, and whether the user answered that they live outside the refused countries (null while they have not): the signs of the hint. */
    readonly timeZone: string
    readonly livesOutside: boolean | null
    /** The versions of the legal pages the user accepted, the oldest first. */
    readonly legalAcceptances: readonly AcceptedLegal[]
    /** The user's right to publish to the bots library, and how many of their bots are switched into it (task 25.7). */
    readonly publishRight: PublishRight
  } | null>
  /**
   * Blocks an active user and pauses their active bots, as one change; false when the user is not active (or is not there), which changes nothing.
   */
  block(userId: string, at: Date): Promise<boolean>
  /** Lets a blocked user in again, leaving their bots paused; false when the user is not blocked. */
  unblock(userId: string): Promise<boolean>
  /**
   * How the identity provider knows a user: by their subject (none until the first sign-in), and whether only Google signs them in, so that
   * the provider keeps no password and no authenticator app for them. Nothing when there is no such user.
   */
  identityOf(userId: string): Promise<{
    readonly subject: string | null
    readonly googleOnly: boolean
    /** Whether the user holds a role of the admin area. */
    readonly admin: boolean
  } | null>
  /** Records that the user has no authenticator app any more, as the service sees it. */
  recordAuthenticatorOff(userId: string): Promise<void>
  /** Closes the test mode for a user who is there, or opens it again; true when it changed. */
  setTestClosed(userId: string, closed: boolean, at: Date): Promise<boolean>
  /** Puts the bots of a user who is there on the service's keys, or back on their own; true when it changed. */
  setServiceKeys(userId: string, on: boolean, at: Date): Promise<boolean>
}
