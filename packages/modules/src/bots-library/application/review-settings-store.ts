/** A rule of the review by tags as the store keeps it: the users who hold every one of its tags get its value. */
export interface StoredReviewRule {
  readonly id: string
  readonly tagIds: readonly string[]
  /** Whether the first publishing of a bot waits for a review. */
  readonly review: boolean
  /** Whether the updates of a bot wait for one (I-199). */
  readonly reviewUpdates: boolean
}

/** The settings of the review before a bot is in the bots library; with nothing saved both values are off and there are no rules. */
export interface StoredReviewSettings {
  readonly unpaid: boolean
  readonly unpaidUpdates: boolean
  readonly paid: boolean
  readonly paidUpdates: boolean
  /** In the admin's order: the first that fits a user holds. */
  readonly rules: readonly StoredReviewRule[]
  readonly updatedAt: Date | null
}

/** What a save of the settings did. */
export const REVIEW_SAVE = { Saved: 'saved', TagMissing: 'tag-missing', Stale: 'stale' } as const
export type ReviewSave = (typeof REVIEW_SAVE)[keyof typeof REVIEW_SAVE]

/** The store of the settings of the review (task 25.10). */
export interface ReviewSettingsStore {
  read(): Promise<StoredReviewSettings>
  /**
   * Replaces all the settings in one transaction: the rules that are not in `rules` are deleted, the others keep their ids and take their new place.
   * The save holds only if the settings are still those that were read (`basedOn` is their `updatedAt`, none when nothing was saved): another admin who saved
   * since makes it `stale`, so that a page left open never writes old values over new ones. A tag that is not there (deleted before the save, or in the same moment) refuses the whole save, because the key of a rule's tag refuses it.
   */
  save(settings: Omit<StoredReviewSettings, 'updatedAt'>, at: Date, basedOn: Date | null): Promise<ReviewSave>
}
