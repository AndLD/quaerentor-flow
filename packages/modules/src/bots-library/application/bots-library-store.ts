import type { BotReviewState, CoverColor, ReviewBasis } from '@quaerentor/contracts'
import type { OwnerFacts } from './public-rule.js'
import type { ChosenChannel } from './public-channels.js'
import type { SnapshotContent, SourcesView } from './snapshot-content.js'

/** Where a snapshot stands (I-199): the one everyone reads, the one that waits for an admin, or a public one that was replaced. */
export const SNAPSHOT_STATUS = { Public: 'public', Waiting: 'waiting', Earlier: 'earlier' } as const
export type SnapshotStatus = (typeof SNAPSHOT_STATUS)[keyof typeof SNAPSHOT_STATUS]

/** A snapshot as the store holds it. `content` is none when its settings cannot be read: such a snapshot shows nothing. */
export interface StoredSnapshot {
  readonly id: string
  readonly status: SnapshotStatus
  readonly madeAt: Date
  readonly botVersion: number
  readonly fingerprint: string
  readonly content: SnapshotContent | null
}

/** The snapshots of a bot that matter to its owner and to the admins: the public one and the one that waits. */
export interface BotSnapshots {
  readonly public: StoredSnapshot | null
  readonly waiting: StoredSnapshot | null
}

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
  /** The public page shows no history of runs. */
  readonly hideRuns: boolean
  /** The bot has been public at least once. */
  readonly everPublic: boolean
  /** Why the last update was rejected, none otherwise. */
  readonly updateReason: string | null
  /** The snapshot follows the sources that the bot's runs find, when no change by hand waits (I-203). */
  readonly autoUpdate: boolean
  /** The Telegram channels its user switched on for the public page (I-243), whether or not they are live channels of the bot now. */
  readonly channels: readonly ChosenChannel[]
}

/** A bot of a user with its profile, and the facts about its user that the rule reads. */
export interface BotWithProfile {
  readonly botId: string
  readonly name: string
  /** Whether the bot has a profile row yet (a bot that never had one has the defaults). */
  readonly hasProfile: boolean
  readonly deleted: boolean
  readonly profile: StoredProfile
  /** The settings as they are saved now (as they are stored), the version they are, and their fingerprint. */
  readonly live: { readonly configuration: unknown; readonly version: number; readonly fingerprint: string }
  readonly snapshots: BotSnapshots
  /** The presses of the buttons of the bot's channels by the id of the destination, in all and for the last days (I-243); a channel never pressed is not in it. */
  readonly presses: ReadonlyMap<string, { readonly total: number; readonly recent: number }>
  readonly owner: OwnerFacts & { readonly publishDeniedReason: string | null; readonly name: string | null }
}

/** What a save of the profile found. */
export const PROFILE_SAVE = {
  Saved: 'saved',
  Missing: 'missing',
  Conflict: 'conflict',
  /** The settings of the bot as they are saved cannot be read by this version, so no snapshot is made of them. */
  Unreadable: 'unreadable',
  /** An automatic update that found nothing to do under the hold of the bot: switched off, nothing new, a change by hand waits, or not public. */
  Skipped: 'skipped'
} as const
export type ProfileSave = (typeof PROFILE_SAVE)[keyof typeof PROFILE_SAVE]

/** What taking back the update that waits found (I-211). */
export const TAKE_BACK = {
  Taken: 'taken',
  /** The user has no such bot. */
  Missing: 'missing',
  /** No update waits: none was made, an admin decided meanwhile, or the user took it back already. */
  NothingWaits: 'nothing-waits'
} as const
export type TakeBack = (typeof TAKE_BACK)[keyof typeof TAKE_BACK]

/** What a save found, and the keys of the pictures that no snapshot of this bot shows any more (a file is deleted when no profile or snapshot shows it). */
export interface ProfileSaved {
  readonly outcome: ProfileSave
  readonly released: readonly string[]
}

/** The facts of the profile that a save was decided from. */
export interface ExpectedProfile {
  readonly exists: boolean
  readonly published: boolean
  readonly review: BotReviewState
  /** The snapshots the save was decided from: the one that waits and the public one, by their ids (none for none). */
  readonly waiting: string | null
  readonly public: string | null
}

/** What a change of the profile sets. */
export interface ProfileChange {
  readonly published?: boolean
  readonly anonymous?: boolean
  readonly description?: string
  readonly coverColor?: CoverColor | null
  readonly hideRuns?: boolean
  /** The checkbox of the automatic update (I-203). */
  readonly autoUpdate?: boolean
  /** The channels switched on, the whole set (I-243); a change of it is a version of the bot made by its user, as a new description is. */
  readonly channels?: readonly ChosenChannel[]
  /**
   * The save is an automatic update (I-203): it makes its snapshot only if, under the hold of the bot, the checkbox is on, the bot is public, the bot has
   * a version that no snapshot was made of, and no change by hand has come since the public snapshot; else it changes nothing and says `skipped`.
   */
  readonly automatic?: boolean
  /** The moment the bot was published, set by the save that switches it on. */
  readonly publishedAt?: Date
  /**
   * The snapshot the save makes of the bot as it is saved at that moment, read by the store inside the save: where it goes (the one everyone reads, or
   * the one that waits for an admin), and the sources that the library suggests for the bot.
   */
  readonly snapshot?: {
    readonly place: typeof SNAPSHOT_STATUS.Public | typeof SNAPSHOT_STATUS.Waiting
    /** Read after the bot is held against a save, so that the sources and the settings are of one saved state. */
    readonly sources: () => Promise<SourcesView>
  }
  /** The save takes the bot out of the library: every snapshot is deleted. */
  readonly takeOut?: boolean
  /** The review that the save sets, whole: a bot taken out has none, one switched on or asked for again waits where the review holds (task 25.10). */
  readonly review?: {
    readonly state: BotReviewState
    readonly basis: ReviewBasis | null
    readonly ruleId: string | null
    readonly askedAt: Date | null
  }
}

/** A public bot as the store reads it: only the facts that the public view is made of, and the snapshot that holds the rest. */
export interface StoredPublicBot {
  readonly id: string
  readonly snapshot: StoredSnapshot
  /**
   * The channels the bot's live settings post to: words that a post of its runs may name, which are taken out of it. They are read to be left out and are
   * never shown (a snapshot holds none).
   */
  readonly channels: readonly string[]
  /**
   * The ids of the channels of its snapshot that the page offers now (I-243): those its owner has switched on and that are live channels of the bot. A
   * channel switched off, taken off the bot or put out of `live` is hidden at once, though the snapshot still holds it until the next update.
   */
  readonly channelIds: readonly string[]
  readonly profile: StoredProfile & { readonly publishedAt: Date }
  readonly author: { readonly name: string | null; readonly avatarKey: string | null }
}

/** The store of the bots library. */
export interface BotsLibraryStore {
  /** A user's bot with its profile, the settings as they are saved and its snapshots; nothing for a bot of another user or one the user deleted. */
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
  ): Promise<ProfileSaved>
  /**
   * Deletes the snapshot that waits for an admin's review of a bot that has a public one, and nothing else (I-211): the public snapshot, the likes, the
   * history, the places and the changes in the bot stay. It is decided under the hold of the bot and the lock of its profile, one after the other with a
   * press, an admin's decision and an automatic update. The keys are of the pictures that no snapshot shows any more.
   */
  takeBackUpdate(
    userId: string,
    botId: string
  ): Promise<{ readonly outcome: TakeBack; readonly released: readonly string[] }>
  /** A bot that is public by the one rule, whoever asks, with its public snapshot; nothing for any other bot. */
  publicBot(botId: string): Promise<StoredPublicBot | null>
  /**
   * A bot of the user as the public would read it after an update (the bot as it is saved now, the author's name as it stands, a day for the publishing it
   * has not had yet), public or not; nothing for a bot of another user or a deleted one. Its snapshot is made of the bot and written nowhere.
   */
  previewBot(userId: string, botId: string, now: Date, sources: SourcesView): Promise<StoredPublicBot | null>
  /**
   * A bot as the admin who reviews it reads it: the snapshot that waits, else the public one, with the public one beside it; nothing for a bot with
   * neither or a deleted one.
   */
  reviewBot(botId: string): Promise<{ readonly bot: StoredPublicBot; readonly public: StoredSnapshot | null } | null>
  /** The tags (as keys) of each public bot of the users other than this one, so that the settings of a bot suggest what others use. */
  publicTagKeys(userId: string): Promise<readonly (readonly string[])[]>
  /** The user of a bot that is not deleted; nothing for a bot that is gone (an automatic update acts for the bot's owner). */
  ownerOf(botId: string): Promise<string | null>
  /**
   * Whether a version after `version` was made by hand and the public would see it (I-203): by a user or an admin, and it changed the name, the public
   * profile or the sources, or settings that a snapshot holds (its fingerprint differs from the version before it). A channel or a secret is in no
   * snapshot, so changing it is none; a version with no list of changes counts as one.
   */
  changedByHandSince(botId: string, version: number): Promise<boolean>
  /**
   * Takes the right to tell the admins that a bot of the places was changed by its user (I-208): true, and the day of the notice is kept, when the bot has
   * a place, an admin has looked at it before, it is public now, and the admins were not told since they last looked; so several updates tell once.
   */
  claimChangeNotice(botId: string, at: Date): Promise<boolean>
}

/** What a bot has been liked and copied: the counts of the bots library. */
export interface LibraryCount {
  readonly likes: number
  /** How many copies were made of it, and how many users made them (one for a user, however many copies). */
  readonly copies: number
  readonly copiers: number
  /** How many times the buttons of the bot's channels were pressed, in all (I-243); the admins read it, and the public never does. */
  readonly presses: number
}

/** The reader of the counts of likes and copies (task 25.1); every count is zero until a like or a copy is written. */
export interface LibraryCounts {
  /** The counts of each bot; a bot that is unknown or deleted has zeros, and a deleted user's like or copy is not counted. */
  of(botIds: readonly string[]): Promise<ReadonlyMap<string, LibraryCount>>
}
