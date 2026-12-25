import { type Clock, type Notifier, NOTIFICATION_KIND } from '@quaerentor/kernel'
import { z } from 'zod'
import type { PublicSources } from '../../library/index.js'
import type { SnapshotFollower } from '../../bot-versions/index.js'
import { askingFor, factsOf, sourcesViewOf } from './asking.js'
import { PROFILE_SAVE, SNAPSHOT_STATUS, type BotsLibraryStore } from './bots-library-store.js'
import { isPublic } from './public-rule.js'
import type { ReviewRules } from './review-rules.js'

const isId = (id: string): boolean => z.uuid().safeParse(id).success

/** How many times an automatic update is tried again when the profile or its snapshots changed meanwhile. */
const MOST_ATTEMPTS = 5

/**
 * The public snapshot of a bot that follows the sources its runs find (I-203). It is asked after an automatic version of the bot (a site that a run found,
 * or that the clearing of a run took away) and when the checkbox is switched on, and it makes a snapshot of the bot as it is saved then only if
 *
 * - the bot's user left the checkbox on (it is on for every bot unless they switched it off);
 * - the bot is public, with a public snapshot, by the one rule (taken out, blocked, a user who may not publish or an account that is not active: none);
 * - the bot has a version that no snapshot was made of, and no version by hand that the public would see has come since the public snapshot, so that
 *   all the changes that wait are automatic. A change by hand that waits keeps every change, the automatic ones too, for the press of "Update in the
 *   library".
 *
 * Where an admin reads the updates of this user's bots the snapshot waits for the review as any update does, and the public one stays until then. It is
 * decided under the hold of the bot and the lock of its profile, in the same transaction as a press, so that the two are taken one after the other.
 */
export class AutomaticUpdate implements SnapshotFollower {
  constructor(
    private readonly store: BotsLibraryStore,
    private readonly sources: Pick<PublicSources, 'of' | 'privateFeedsOf'>,
    private readonly clock: Clock,
    private readonly review: Pick<ReviewRules, 'holdingFor'>,
    private readonly notifier: Pick<Notifier, 'tellAdmins'>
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
        !isPublic(factsOf(bot))
      )
        return
      const at = this.clock.now()
      const asking = await askingFor(this.review, userId, bot, at, true)
      if (asking === undefined) return
      const saved = await this.store.saveProfile(
        userId,
        botId,
        {
          automatic: true,
          snapshot: { place: asking.place, sources: () => sourcesViewOf(this.sources, botId) },
          ...(asking.review && { review: asking.review })
        },
        at,
        {
          exists: bot.hasProfile,
          published: profile.published,
          review: profile.review,
          waiting: snapshots.waiting?.id ?? null,
          public: snapshots.public.id
        }
      )
      if (saved.outcome === PROFILE_SAVE.Conflict) continue
      // The admins are told once for a bot that waits: a newer automatic update replaces the one that waits and tells them nothing more
      if (
        saved.outcome === PROFILE_SAVE.Saved &&
        asking.place === SNAPSHOT_STATUS.Waiting &&
        snapshots.waiting === null
      ) {
        await this.notifier.tellAdmins({
          kind: NOTIFICATION_KIND.BotAwaitsLibraryReview,
          params: { botId, botName: bot.name },
          key: `${NOTIFICATION_KIND.BotAwaitsLibraryReview}:${botId}:${at.toISOString()}`
        })
      }
      return
    }
  }
}
