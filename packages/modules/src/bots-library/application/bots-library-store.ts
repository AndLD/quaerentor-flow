import type { BotReviewState, CoverColor, ReviewBasis } from '@quaerentor/contracts'
import type { OwnerFacts } from './public-rule.js'

/** A bot's public profile as the store holds it; a bot that never had one has the defaults. */
export interface StoredProfile {
  readonly published: boolean
  readonly publishedAt: Date | null
  readonly anonymous: boolean
  readonly description: string
  readonly imageKey: string | null
  readonly coverImageKey: string | null
  readonly coverColor: CoverColor | null
  readonly blockedReason: string | null
  readonly blocked: boolean
  readonly promoted: boolean
  readonly review: BotReviewState
  readonly reviewReason: string | null
}

/** A bot of a user with its profile, and the facts about its user that the rule reads. */
export interface BotWithProfile {
  readonly botId: string
  readonly name: string
  /** Whether the bot has a profile row yet (a bot that never had one has the defaults). */
  readonly hasProfile: boolean
  readonly deleted: boolean
  readonly profile: StoredProfile
  readonly owner: OwnerFacts & { readonly publishDeniedReason: string | null; readonly name: string | null }
}

/** What a save of the profile found. */
export const PROFILE_SAVE = { Saved: 'saved', Missing: 'missing', Conflict: 'conflict' } as const
export type ProfileSave = (typeof PROFILE_SAVE)[keyof typeof PROFILE_SAVE]

/** The facts of the profile that a save was decided from. */
export interface ExpectedProfile {
  readonly exists: boolean
  readonly published: boolean
  readonly review: BotReviewState
}

/** What a change of the profile sets. */
export interface ProfileChange {
  readonly published?: boolean
  readonly anonymous?: boolean
  readonly description?: string
  readonly coverColor?: CoverColor | null
  /** The moment the bot was published, set by the save that switches it on. */
  readonly publishedAt?: Date
  /** The save changes what the public reads of the profile (the description, the author's naming or the cover colour): an approved bot is marked as changed. */
  readonly edited?: boolean
  /** The review that the save sets, whole: a bot taken out has none, one switched on or asked for again waits where the review holds (task 25.10). */
  readonly review?: {
    readonly state: BotReviewState
    readonly basis: ReviewBasis | null
    readonly ruleId: string | null
    readonly askedAt: Date | null
  }
}

/** A public bot as the store reads it: only the facts that the public view is made of. */
export interface StoredPublicBot {
  readonly id: string
  readonly name: string
  /** The newest version's settings as they are stored; unreadable ones are not public. */
  readonly configuration: unknown
  readonly profile: StoredProfile & { readonly publishedAt: Date }
  readonly author: { readonly name: string | null; readonly avatarKey: string | null }
}

/** The store of the bots library. */
export interface BotsLibraryStore {
  /** A user's bot with its profile; nothing for a bot of another user or one the user deleted. */
  profileOf(userId: string, botId: string): Promise<BotWithProfile | null>
  /**
   * Changes the profile of a bot of the user, made if it had none, **only if it still stands as it was read** (`expected`): the review is decided
   * from what was read, so a save made against a profile that another request changed meanwhile is refused (`conflict`), and the caller reads again.
   * `missing` when the user has no such bot.
   */
  saveProfile(
    userId: string,
    botId: string,
    change: ProfileChange,
    at: Date,
    expected: ExpectedProfile
  ): Promise<ProfileSave>
  /** A bot that is public by the one rule, whoever asks; nothing for any other bot. */
  publicBot(botId: string): Promise<StoredPublicBot | null>
  /**
   * A bot of the user as the public would read it, public or not (its author's name as it stands, a day for the publishing it has not had yet);
   * nothing for a bot of another user or a deleted one.
   */
  previewBot(userId: string, botId: string, now: Date): Promise<StoredPublicBot | null>
  /** The tags (as keys) of each public bot of the users other than this one, so that the settings of a bot suggest what others use. */
  publicTagKeys(userId: string): Promise<readonly (readonly string[])[]>
}

/** What a bot has been liked and copied: the counts of the bots library. */
export interface LibraryCount {
  readonly likes: number
  /** How many copies were made of it, and how many users made them (one for a user, however many copies). */
  readonly copies: number
  readonly copiers: number
}

/** The reader of the counts of likes and copies (task 25.1); every count is zero until a like or a copy is written. */
export interface LibraryCounts {
  /** The counts of each bot; a bot that is unknown or deleted has zeros, and a deleted user's like or copy is not counted. */
  of(botIds: readonly string[]): Promise<ReadonlyMap<string, LibraryCount>>
}
