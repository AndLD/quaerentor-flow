import type { BotState } from '@quaerentor/contracts'

/** How many bots a runner group takes, by state. */
export interface GroupOfBots {
  readonly group: string
  readonly active: number
  readonly paused: number
}

/** A bot of a runner group with its owner. */
export interface RunnerBotRecord {
  readonly id: string
  readonly name: string
  readonly state: BotState
  readonly ownerId: string
  readonly ownerEmail: string | null
  readonly createdAt: Date
}

/** The place in a group's bots after which a page begins. */
export interface RunnerBotPosition {
  readonly createdAt: Date
  readonly id: string
}

/** The store the admin area reads the runner groups of the bots from. */
export interface RunnerStore {
  /** The runner groups that a bot (not deleted) is in, with the number of its bots by state. */
  groups(): Promise<readonly GroupOfBots[]>
  /** The bots of a group that are not deleted, the newest first, `size` of them after a position. */
  botsOf(group: string, after: RunnerBotPosition | null, size: number): Promise<readonly RunnerBotRecord[]>
}
