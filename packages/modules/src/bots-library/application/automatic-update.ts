import type { Clock } from '@quaerentor/kernel'
import { z } from 'zod'
import type { PublicSources } from '../../library/index.js'
import type { SnapshotFollower } from '../../bot-versions/index.js'
import { factsOf, sourcesViewOf } from './asking.js'
import { PROFILE_SAVE, SNAPSHOT_STATUS, type BotsLibraryStore } from './bots-library-store.js'
import { isPublic } from './public-rule.js'

const isId = (id: string): boolean => z.uuid().safeParse(id).success

/** How many times an automatic update is tried again when the profile or its snapshots changed meanwhile. */
const MOST_ATTEMPTS = 5

/**
 * The public snapshot of a bot that follows the sources its runs find (I-203). It is asked after an automatic version of the bot (a site that a run found,
 * or that the clearing of a run took away), when the checkbox is switched on, and after an admin approves an update, and it makes a snapshot of the bot as
 * it is saved then only if
 *
 * - the bot's user left the checkbox on (it is on for every bot unless they switched it off);
 * - the bot is public, with a public snapshot, by the one rule (taken out, blocked, a user who may not publish or an account that is not active: none);
 * - no snapshot waits for an admin: one update waits at a time (I-211), and what the admin reads is not replaced under them;
 * - the bot has a version that no snapshot was made of, and no version by hand that the public would see has come since the public snapshot, so that
 *   all the changes that wait are automatic. A change by hand that waits keeps every change, the automatic ones too, for the press of "Update in the
 *   library".
 *
 * **An automatic update needs no review** (I-211, the owner's word): where an admin reads the updates of this user's bots, what the runs found is public
 * at once all the same, and nobody is told. It holds only what the bot's runs found, and a change by hand never goes by it. It is decided under the hold
 * of the bot and the lock of its profile, in the same transaction as a press, so that the two are taken one after the other.
 */
export class AutomaticUpdate implements SnapshotFollower {
  constructor(
    private readonly store: BotsLibraryStore,
    private readonly sources: Pick<PublicSources, 'of' | 'privateFeedsOf'>,
    private readonly clock: Clock
  ) {}

  async follow(botId: string): Promise<void> {
    if (!isId(botId)) return
    for (let tried = 0; tried < MOST_ATTEMPTS; tried += 1) {
      const userId = await this.store.ownerOf(botId)
      const bot = userId === null ? null : await this.store.profileOf(userId, botId)
      if (userId === null || bot === null || bot.deleted) return
      const { profile, snapshots } = bot
      // Cheap reasons not to follow, read before the hold: the save decides again under it
      if (
        !profile.published ||
        !profile.autoUpdate ||
        profile.updateReason !== null ||
        snapshots.public === null ||
        snapshots.waiting !== null ||
        !isPublic(factsOf(bot))
      )
        return
      const saved = await this.store.saveProfile(
        userId,
        botId,
        {
          automatic: true,
          snapshot: { place: SNAPSHOT_STATUS.Public, sources: () => sourcesViewOf(this.sources, botId) }
        },
        this.clock.now(),
        {
          exists: bot.hasProfile,
          published: profile.published,
          review: profile.review,
          waiting: null,
          public: snapshots.public.id
        }
      )
      if (saved.outcome === PROFILE_SAVE.Conflict) continue
      return
    }
  }
}
