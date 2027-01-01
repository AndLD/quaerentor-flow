import type { BotConfiguration, BotState, PauseReason, SourcesChange } from '@quaerentor/contracts'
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

/** The draft of a bot's settings as the store holds it: the settings with the live channels of the time it was saved (task 21.15). */
export interface StoredDraft {
  readonly botId: string
  /** The live version the draft was made over. */
  readonly baseVersion: number
  /** Raised by each save; a save names the one it read. */
  readonly revision: number
  readonly configuration: BotConfiguration
  readonly createdAt: Date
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

/** The schedule a listed bot runs on, which the list's next runs are read from. */
interface ListedSchedule {
  readonly times: readonly string[]
  /** Whether its scheduled runs start: not where it has destinations and none is live (task 21.14). */
  readonly live: boolean
  /** Whether it has a digest whose owner's own chat is off, which its readers may still get the posts of (task 27.4). */
  readonly offDigest?: boolean
  readonly timeZone: string
}

/** A bot of a user's list: with its schedule, or with none because its stored settings cannot be read by this version (I-179). */
export type ListedBot = BotSummary & (ListedSchedule | { readonly unreadable: true })

/** A bot of a user's list with the time of its next scheduled run: none for a paused bot, or one whose settings cannot be read. */
export type BotOverview = BotSummary & { readonly nextRunAt: Date | null; readonly unreadable?: true }

/** Why a change of a bot did not happen. */
export const BOT_FAILURE = {
  /** No bot of this id belongs to the user (another user's bot is not told apart from none). */
  NotFound: 'not-found',
  /** The save named a version that is no longer the newest: another tab or device saved meanwhile. */
  StaleVersion: 'stale-version',
  /** The save adds a feed address that is not HTTPS, which no run reads. */
  InsecureFeed: 'insecure-feed',
  /** The bot has no draft of its settings (task 21.15). */
  NoDraft: 'no-draft',
  /** The draft was saved, published or discarded since the page read it: another window did (task 21.15). */
  DraftStale: 'draft-stale',
  /** The live settings were saved since the draft was made, and the user has not said to write over them (task 21.15). */
  DraftBehind: 'draft-behind',
  /** The save is an editor's and changes the channels of the bot, their addresses or their modes, or a manager's and changes the digest: the owner's alone (tasks 22.1, I-233). */
  ChannelsOwnerOnly: 'channels-owner-only',
  /** The bot was paused by the user's plan, which has no room for it now: the user chooses what stays active instead of resuming it (task 17.9). */
  PausedByPlan: 'paused-by-plan'
} as const
export type BotFailure = (typeof BOT_FAILURE)[keyof typeof BOT_FAILURE]

/** A change of a bot that the user's plan refuses: the limit it would pass. */
export interface LimitBreach {
  readonly limit: BotShapeLimit | typeof LIMIT.Bots
}

/** A version of a bot that the service made by itself, with the sources it added and took away (I-202). */
export interface AutomaticVersion {
  readonly version: number
  readonly at: Date
  readonly change: SourcesChange
}
