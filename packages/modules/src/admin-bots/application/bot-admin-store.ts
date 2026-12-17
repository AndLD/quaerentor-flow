import type { BotState, PauseReason } from '@quaerentor/contracts'

/** A bot of any user as the admin area reads it, with its owner. */
export interface AdminBotRecord {
  readonly id: string
  readonly name: string
  readonly state: BotState
  readonly pauseReason?: PauseReason
  readonly version: number
  readonly runnerGroup: string
  readonly ownerId: string
  readonly ownerEmail: string | null
  readonly createdAt: Date
  readonly updatedAt: Date
}

/** The place in the list after which a page begins. */
export interface BotPosition {
  readonly createdAt: Date
  readonly id: string
}

/** The store the admin area reads the bots of every user from. */
export interface BotAdminStore {
  /** The bots that are not deleted and match the search (any when it is empty), the newest first, `size` of them after a position. */
  page(search: string, after: BotPosition | null, size: number): Promise<readonly AdminBotRecord[]>
  /** A bot that is not deleted; nothing when there is no such bot. */
  find(botId: string): Promise<AdminBotRecord | null>
}
