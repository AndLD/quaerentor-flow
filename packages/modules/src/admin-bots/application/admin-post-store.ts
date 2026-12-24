import type { AdminDelivery } from '@quaerentor/contracts'

/** A post of any bot as the admin area reads it. */
export interface AdminPostRecord {
  readonly runId: string
  readonly botId: string
  readonly botName: string
  readonly ownerEmail: string | null
  readonly at: Date
  readonly destinations: readonly AdminDelivery[]
}

/** The place in the list after which a page begins. */
export interface PostPosition {
  readonly at: Date
  readonly runId: string
}

/** The store the admin area reads the posts of every bot from. */
export interface AdminPostStore {
  /** The posts of bots that are not deleted and match the search (any when empty), the newest first, `size` of them after a position. */
  page(search: string, after: PostPosition | null, size: number): Promise<readonly AdminPostRecord[]>
  /** The user whose bot it is, for a bot that is not deleted. */
  ownerOf(botId: string): Promise<string | null>
}
