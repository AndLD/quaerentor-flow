import { BOT_REVIEW_STATE } from '@quaerentor/contracts'
import { NOTIFICATION_KIND } from '@quaerentor/kernel'
import { AutomaticUpdate } from '../../../src/bots-library/application/automatic-update.js'
import {
  type BotsLibraryStore,
  type BotWithProfile,
  PROFILE_SAVE,
  type ProfileChange,
  type ProfileSave,
  SNAPSHOT_STATUS,
  type StoredSnapshot
} from '../../../src/bots-library/application/bots-library-store.js'
import type { Holding } from '../../../src/bots-library/application/review-rules.js'
import { ownerConfiguration } from '../../support/owner-configuration.js'
import { fakeSources } from '../../support/sources-view.js'
import { RecordingAdminNotices } from '../../support/review.js'

// The automatic update of a public snapshot (I-203) over a store that says what it is asked: what it decides before the hold, how it asks again, and whom it
// tells. What the store decides under the hold, and the whole of it over a database, are in the integration test of the bots library.

const BOT = '00000000-0000-4000-8000-0000000000b1'
const OWNER = '00000000-0000-4000-8000-00000000000a'
const at = new Date('2026-12-25T10:00:00Z')

const snapshot = (id: string, status: StoredSnapshot['status']): StoredSnapshot => ({
  id,
  status,
  madeAt: at,
  botVersion: 1,
  fingerprint: 'fp',
  content: null
})

const bot = (
  change: { profile?: Partial<BotWithProfile['profile']>; waiting?: boolean; public?: boolean; deleted?: boolean } = {}
): BotWithProfile => ({
  botId: BOT,
  name: 'Cat news',
  hasProfile: true,
  deleted: change.deleted ?? false,
  profile: {
    published: true,
    publishedAt: at,
    anonymous: false,
    description: '',
    imageKey: null,
    coverImageKey: null,
    coverColor: null,
    blockedReason: null,
    blocked: false,
    promoted: false,
    review: BOT_REVIEW_STATE.None,
    reviewReason: null,
    hideRuns: false,
    everPublic: true,
    updateReason: null,
    autoUpdate: true,
    ...change.profile
  },
  live: { configuration: ownerConfiguration, version: 2, fingerprint: 'fp-live' },
  snapshots: {
    public: change.public === false ? null : snapshot('public-1', SNAPSHOT_STATUS.Public),
    waiting: change.waiting === true ? snapshot('waiting-1', SNAPSHOT_STATUS.Waiting) : null
  },
  owner: {
    active: true,
    deleting: false,
    mayPublish: true,
    named: true,
    publishDeniedReason: null,
    name: 'Ann'
  }
})

const holding = (reviewUpdates: boolean): Holding => ({ review: false, reviewUpdates, basis: 'unpaid', rule: null })

function setUp(
  options: {
    bot?: BotWithProfile | null
    owner?: string | null
    saves?: readonly ProfileSave[]
    reviewUpdates?: boolean
  } = {}
): {
  follower: AutomaticUpdate
  saved: { change: ProfileChange; expected: unknown }[]
  notices: RecordingAdminNotices
} {
  const saved: { change: ProfileChange; expected: unknown }[] = []
  const answers = [...(options.saves ?? [PROFILE_SAVE.Saved])]
  const read = options.bot === undefined ? bot() : options.bot
  const store = {
    ownerOf: () => Promise.resolve(options.owner === undefined ? OWNER : options.owner),
    profileOf: () => Promise.resolve(read),
    saveProfile: (_user: string, _bot: string, change: ProfileChange, _at: Date, expected: unknown) => {
      saved.push({ change, expected })
      return Promise.resolve({ outcome: answers.shift() ?? PROFILE_SAVE.Saved, released: [] })
    }
  } as unknown as BotsLibraryStore
  const notices = new RecordingAdminNotices()
  const follower = new AutomaticUpdate(
    store,
    fakeSources(),
    { now: () => at },
    { holdingFor: () => Promise.resolve(holding(options.reviewUpdates === true)) },
    notices
  )
  return { follower, saved, notices }
}

describe('the automatic update of a public snapshot', () => {
  it('asks the store for a snapshot of the bot that is public at once, as the owner’s update, deciding the rest under the hold', async () => {
    const { follower, saved, notices } = setUp()

    await follower.follow(BOT)

    expect(saved).toHaveLength(1)
    expect(saved[0]?.change).toMatchObject({ automatic: true, snapshot: { place: SNAPSHOT_STATUS.Public } })
    expect(saved[0]?.change.review).toBeUndefined()
    expect(saved[0]?.expected).toEqual({
      exists: true,
      published: true,
      review: BOT_REVIEW_STATE.None,
      waiting: null,
      public: 'public-1'
    })
    expect(notices.told).toEqual([])
  })

  it('makes a snapshot that waits where an admin reads the updates, tells the admins once, and not again for the one that replaces it', async () => {
    const first = setUp({ reviewUpdates: true })
    await first.follower.follow(BOT)

    expect(first.saved[0]?.change).toMatchObject({
      snapshot: { place: SNAPSHOT_STATUS.Waiting },
      review: { state: BOT_REVIEW_STATE.None }
    })
    expect(first.notices.told).toEqual([
      expect.objectContaining({
        kind: NOTIFICATION_KIND.BotAwaitsLibraryReview,
        params: { botId: BOT, botName: 'Cat news' }
      })
    ])
    const again = setUp({ reviewUpdates: true, bot: bot({ waiting: true }) })
    await again.follower.follow(BOT)

    expect(again.saved).toHaveLength(1)
    expect(again.notices.told).toEqual([])
  })

  it('asks again when the profile changed meanwhile, and gives up after a few tries', async () => {
    const once = setUp({ saves: [PROFILE_SAVE.Conflict, PROFILE_SAVE.Saved] })
    await once.follower.follow(BOT)
    expect(once.saved).toHaveLength(2)

    const always = setUp({ saves: Array.from({ length: 9 }, () => PROFILE_SAVE.Conflict) })
    await always.follower.follow(BOT)
    expect(always.saved).toHaveLength(5)
  })

  it('tells nobody when the store found nothing to do, or the settings cannot be read', async () => {
    for (const outcome of [PROFILE_SAVE.Skipped, PROFILE_SAVE.Unreadable, PROFILE_SAVE.Missing]) {
      const { follower, saved, notices } = setUp({ saves: [outcome], reviewUpdates: true })

      await follower.follow(BOT)

      expect(saved).toHaveLength(1)
      expect(notices.told).toEqual([])
    }
  })

  it.each([
    ['an id that is none', { bot: bot() }, 'not-an-id'],
    ['a bot that is gone', { owner: null }, BOT],
    ['a bot with no read', { bot: null }, BOT],
    ['a bot that was deleted', { bot: bot({ deleted: true }) }, BOT],
    ['a bot that is not in the library', { bot: bot({ profile: { published: false } }) }, BOT],
    ['a bot whose user switched the checkbox off', { bot: bot({ profile: { autoUpdate: false } }) }, BOT],
    ['a bot with no public snapshot', { bot: bot({ public: false }) }, BOT],
    ['a bot whose last update an admin rejected', { bot: bot({ profile: { updateReason: 'No' } }) }, BOT],
    ['a bot that an admin blocked', { bot: bot({ profile: { blocked: true } }) }, BOT],
    ['a bot whose first publishing was rejected', { bot: bot({ profile: { review: BOT_REVIEW_STATE.Rejected } }) }, BOT]
  ])('asks the store for nothing for %s', async (_name, options, botId) => {
    const { follower, saved } = setUp(options)

    await follower.follow(botId)

    expect(saved).toEqual([])
  })
})
