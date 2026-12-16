import type { FeedMissing } from '@quaerentor/kernel'

/** A search run of 0.1.0, as its store held it. */
export interface LegacyRun {
  readonly id: string
  readonly startedAt: Date
  readonly timeWindow: { readonly from: Date; readonly to: Date }
  readonly trigger: 'scheduled' | 'manual'
  /** Absent while the run had not ended. */
  readonly outcome?: 'succeeded' | 'failed'
  readonly finishedAt?: Date
  readonly error?: string
}

/** A news item of 0.1.0: one piece of news that a run took. */
export interface LegacyNewsItem {
  readonly id: string
  readonly runId: string
  readonly title: string
  readonly link: string
  readonly source: string
  readonly summary: string
  readonly publishedAt: Date
  readonly foundBy: readonly string[]
  readonly placement: { readonly topicId: string; readonly partId?: string }
  readonly importance: number
}

/** The ids that a channel gave the messages of a post. */
export interface LegacyChannelMessages {
  readonly channel: { readonly network: string; readonly address: string }
  readonly messageIds: readonly string[]
}

/** A channel that did not get a post whole. */
export interface LegacyMissedChannel extends LegacyChannelMessages {
  readonly reason: string
}

/** A post of 0.1.0: the news items of a run, composed, published to the channels, rejected or deleted. */
export interface LegacyPost {
  readonly id: string
  readonly runId: string
  readonly state: 'composed' | 'published' | 'rejected' | 'deleted'
  readonly composedAt: Date
  readonly publishedAt?: Date
  readonly deletedAt?: Date
  readonly messages: readonly LegacyChannelMessages[]
  readonly missed: readonly LegacyMissedChannel[]
}

/** What the owner set from the admin bot of 0.1.0, which takes the place of the files' and the environment's values. */
export interface LegacySettings {
  readonly schedulePaused: boolean
  readonly scheduleTimes?: readonly string[]
  /** The switch of each source the owner set, by the id of the source. */
  readonly sourceSwitches: Readonly<Record<string, boolean>>
}

/** The five files the owner edited, as read (their rules are the configuration's, checked by the plan). */
export interface LegacyFiles {
  readonly topics: unknown
  readonly searchCriteria: unknown
  readonly postTemplate: unknown
  readonly languageRules: unknown
  readonly sources: unknown
}

/** An outlet that the runs of 0.1.0 found, or that the owner made for a feed. */
export interface LegacyOutlet {
  readonly domain: string
  /** `off` is an outlet that the owner switched off: no source uses it, and no run adds it again. */
  readonly state: 'active' | 'off'
  readonly topics: readonly string[]
  readonly keptRuns: number
  readonly feedUrl?: string
  readonly feedMissing?: FeedMissing
  readonly feedSearchedAt?: Date
  readonly feedByHand?: boolean
  readonly addedByHand?: boolean
  readonly addedByRun?: string
  readonly addedAt: Date
}

/** How a feed of 0.1.0 fared: when it last answered and failed. */
export interface LegacyFeedState {
  readonly url: string
  readonly answeredAt?: Date
  readonly failedAt?: Date
}

/** How many records of 0.1.0 have no home in the service yet. */
export interface LegacyUntransferred {
  readonly candidates: number
}

/** Everything of 0.1.0 that the move reads: its files, its environment, its settings and its store. */
export interface LegacyData {
  readonly files: LegacyFiles
  /** The values of the environment file of the process of 0.1.0. */
  readonly environment: Readonly<Record<string, string>>
  readonly settings: LegacySettings
  readonly runs: readonly LegacyRun[]
  readonly newsItems: readonly LegacyNewsItem[]
  readonly posts: readonly LegacyPost[]
  readonly outlets: readonly LegacyOutlet[]
  readonly feedStates: readonly LegacyFeedState[]
  readonly untransferred: LegacyUntransferred
}
