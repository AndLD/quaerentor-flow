import type { BotConfiguration, BotState, PauseReason } from '@quaerentor/contracts'
import type { BotShapeLimit, LIMIT } from '../../plans/index.js'

/** A destination whose token is set: its hint, never the token. */
export interface TokenStatus {
  readonly destinationId: string
  readonly hint: string
  readonly updatedAt: Date
}

/** A destination whose token is set: its hint, never the token. */
export interface TokenStatus {
  readonly destinationId: string
  readonly hint: string
  readonly updatedAt: Date
}

/** A user's bot as the store holds it, with the newest version of its configuration. */
export interface StoredBot {
  readonly id: string
  readonly userId: string
  readonly name: string
  readonly state: BotState
  readonly pauseReason?: PauseReason
  /** The runner group whose runners take its runs (record 0002). */
  readonly runnerGroup: string
  readonly version: number
  readonly configuration: BotConfiguration
  readonly tokens: readonly TokenStatus[]
  readonly createdAt: Date
  readonly updatedAt: Date
}

export type BotSummary = Omit<StoredBot, 'userId' | 'runnerGroup' | 'configuration' | 'tokens' | 'createdAt'>

/** A bot of a user's list with the schedule it runs on, which the list's next runs are read from. */
export interface ListedBot extends BotSummary {
  readonly times: readonly string[]
  /** Whether its scheduled runs start: not where it has destinations and none is live (task 21.14). */
  readonly live: boolean
  readonly timeZone: string
}

/** A bot of a user's list with the time of its next scheduled run: none for a paused bot. */
export type BotOverview = BotSummary & { readonly nextRunAt: Date | null }

/** Why a change of a bot did not happen. */
export const BOT_FAILURE = {
  /** No bot of this id belongs to the user (another user's bot is not told apart from none). */
  NotFound: 'not-found',
  /** The save named a version that is no longer the newest: another tab or device saved meanwhile. */
  StaleVersion: 'stale-version',
  /** The save adds a feed address that is not HTTPS, which no run reads. */
  InsecureFeed: 'insecure-feed'
} as const
export type BotFailure = (typeof BOT_FAILURE)[keyof typeof BOT_FAILURE]

/** A change of a bot that the user's plan refuses: the limit it would pass. */
export interface LimitBreach {
  readonly limit: BotShapeLimit | typeof LIMIT.Bots
}
