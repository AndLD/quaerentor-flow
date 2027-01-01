import { jest } from '@jest/globals'
import { ForbiddenException, NotFoundException } from '@nestjs/common'
import { NO_MANAGER_NOTICES } from '../../support/manager-fakes.js'
import { API_ERROR_CODE, BOT_REVIEW_STATE, type BotProfile, LIBRARY_KIND, PUBLISH_BLOCK } from '@quaerentor/contracts'
import { normalizedAddress } from '../../../src/library/index.js'
import { ownerConfiguration } from '../../support/owner-configuration.js'
import { CHANNEL_JOIN, ChannelJoin } from '../../../src/bots-library/application/channel-join.js'
import { CHANNEL_REFUSAL } from '../../../src/bots-library/application/public-channels.js'
import { BOTS_LIBRARY, BotsLibrary, PROFILE_FAILURE } from '../../../src/bots-library/application/bots-library.js'
import type { BotsLibraryStore, BotWithProfile } from '../../../src/bots-library/application/bots-library-store.js'
import { LIBRARY_ADMIN, LibraryAdmin } from '../../../src/bots-library/application/library-admin.js'
import { LibraryAdminController } from '../../../src/bots-library/interfaces/library-admin.controller.js'
import { LIBRARY_COUNTS } from '../../../src/bots-library/application/library-counts.js'
import { LIBRARY_LIKES, LibraryLikes } from '../../../src/bots-library/application/library-likes.js'
import { LIBRARY_LIST, LibraryList } from '../../../src/bots-library/application/library-list.js'
import { LIBRARY_RUNS, type LibraryRuns } from '../../../src/bots-library/application/library-runs.js'
import type { BotImages } from '../../../src/bot-images/index.js'
import { PROFILE_SAVE } from '../../../src/bots-library/application/bots-library-store.js'
import { liveContentOf } from '../../../src/bots-library/application/snapshot-content.js'
import { BotsLibraryModule } from '../../../src/bots-library/bots-library.module.js'
import { PICTURE_READERS, PictureReaders } from '../../../src/bots-library/application/picture-readers.js'
import { BotImageFilesController } from '../../../src/bots-library/interfaces/bot-image-files.controller.js'
import { REVIEW_RULES, ReviewRules } from '../../../src/bots-library/application/review-rules.js'
import { PrismaLibraryCounts } from '../../../src/bots-library/infrastructure/prisma-library-counts.js'
import { PrismaLibraryRuns } from '../../../src/bots-library/infrastructure/prisma-library-runs.js'
import {
  BotProfileController,
  PublicBotsController,
  PublicLibraryController,
  TagSuggestionsController
} from '../../../src/bots-library/interfaces/bots-library.controller.js'
import { NEVER_REVIEWED, RecordingAdminNotices } from '../../support/review.js'
import { fakeSources, viewOf } from '../../support/sources-view.js'

const at = new Date('2026-12-24T10:00:00Z')
const noRuns: LibraryRuns = {
  lastRunOf: () => Promise.resolve(new Map()),
  publishedRuns: () => Promise.resolve([]),
  hiddenCount: () => Promise.resolve(0)
}
const BOT = '00000000-0000-4000-8000-0000000000b1'
const USER = '00000000-0000-4000-8000-00000000000a'

const stored = (
  change: { owner?: Partial<BotWithProfile['owner']>; profile?: Partial<BotWithProfile['profile']> } = {}
): BotWithProfile => ({
  botId: BOT,
  name: 'Cat news',
  hasProfile: true,
  deleted: false,
  profile: {
    published: false,
    publishedAt: null,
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
    everPublic: false,
    updateReason: null,
    autoUpdate: true,
    channels: [],
    ...change.profile
  },
  live: { configuration: ownerConfiguration, version: 1, fingerprint: 'fp-live' },
  presses: new Map(),
  snapshots: { public: null, waiting: null },
  owner: {
    active: true,
    deleting: false,
    mayPublish: true,
    named: true,
    publishDeniedReason: null,
    name: 'Ann',
    ...change.owner
  }
})

const noImages = { available: true, discardUnused: () => Promise.resolve() }
const NO_PROFILE_IMAGES = { set: () => Promise.resolve(false), remove: () => Promise.resolve(false) }

function libraryOf(
  bot: BotWithProfile | null,
  saves = true,
  images: Pick<BotImages, 'available' | 'discardUnused'> = noImages
): { library: BotsLibrary; saved: unknown[] } {
  const saved: unknown[] = []
  const store: BotsLibraryStore = {
    profileOf: () => Promise.resolve(bot),
    saveProfile: (_user, _bot, change) => {
      saved.push(change)
      return Promise.resolve({ outcome: saves ? PROFILE_SAVE.Saved : PROFILE_SAVE.Missing, released: [] })
    },
    publicBot: () => Promise.resolve(null),
    previewBot: () => Promise.resolve(null),
    reviewBot: () => Promise.resolve(null),
    publicTagKeys: () => Promise.resolve([]),
    ownerOf: () => Promise.resolve(null),
    changedByHandSince: () => Promise.resolve(false),
    claimChangeNotice: () => Promise.resolve(false),
    takeBackUpdate: () => Promise.resolve({ outcome: 'nothing-waits' as const, released: [] })
  }
  const counts = { of: () => Promise.resolve(new Map()) }
  return {
    library: new BotsLibrary(
      store,
      counts,
      fakeSources(),
      { now: () => at },
      images,
      noRuns,
      NEVER_REVIEWED,
      new RecordingAdminNotices()
    ),
    saved
  }
}

describe('the owner of a bot changing its public profile (task 25.1)', () => {
  it("is refused by what keeps the bot out, with the admin's reason where there is one, and by an account that is not active with none", async () => {
    const blocked = libraryOf(stored({ profile: { blocked: true, blockedReason: 'Spam' } }))
    const denied = libraryOf(stored({ owner: { mayPublish: false, publishDeniedReason: 'Abuse' } }))
    const inactive = libraryOf(stored({ owner: { active: false } }))

    expect(await blocked.library.update(USER, BOT, { published: true })).toEqual({
      ok: false,
      error: { refused: PUBLISH_BLOCK.BotBlocked, reason: 'Spam' }
    })
    expect(await denied.library.update(USER, BOT, { published: true })).toEqual({
      ok: false,
      error: { refused: PUBLISH_BLOCK.UserMayNotPublish, reason: 'Abuse' }
    })
    expect(await inactive.library.update(USER, BOT, { published: true })).toMatchObject({
      ok: false,
      error: { refused: PUBLISH_BLOCK.AccountNotActive }
    })
    expect(blocked.saved).toHaveLength(0)
  })

  it('is refused the end of an anonymous bot of a user with no name while it is published, and is told nothing of an old reason', async () => {
    const published = libraryOf(stored({ owner: { named: false }, profile: { published: true, anonymous: true } }))

    expect(await published.library.update(USER, BOT, { anonymous: false })).toEqual({
      ok: false,
      error: PROFILE_FAILURE.AuthorUnnamed
    })
    const old = libraryOf(
      stored({ profile: { blocked: false, blockedReason: 'Old' }, owner: { publishDeniedReason: 'Old' } })
    )
    expect(await old.library.profileOf(USER, BOT)).toMatchObject({
      ok: true,
      value: { blockedReason: null, mayPublishReason: null }
    })
  })

  it("finds no bot that is not the user's, that is deleted, or that vanished while it was saved", async () => {
    expect(await libraryOf(null).library.profileOf(USER, BOT)).toEqual({ ok: false, error: PROFILE_FAILURE.NotFound })
    expect(await libraryOf({ ...stored(), deleted: true }).library.update(USER, BOT, { published: true })).toEqual({
      ok: false,
      error: PROFILE_FAILURE.NotFound
    })
    expect(await libraryOf(stored(), false).library.update(USER, BOT, { description: 'x' })).toEqual({
      ok: false,
      error: PROFILE_FAILURE.NotFound
    })
  })

  it('sets the time of the publishing only when the switch goes on', async () => {
    const off = libraryOf(stored())
    const on = libraryOf(stored({ profile: { published: true, publishedAt: at } }))

    await off.library.update(USER, BOT, { published: true })
    await on.library.update(USER, BOT, { published: true })

    // Switched on, the bot has no review where none holds; a bot already on is not asked again
    expect(off.saved).toEqual([
      {
        published: true,
        publishedAt: at,
        snapshot: { place: 'public', sources: expect.any(Function) as () => Promise<never[]> },
        review: { state: BOT_REVIEW_STATE.None, basis: null, ruleId: null, askedAt: null }
      }
    ])
    expect(on.saved).toEqual([{ published: true }])
  })
})

/** A feed of the owner's bot, as the library holds its address: a feed that the bot no longer holds is not shown. */
const LIVE_FEED = normalizedAddress(LIBRARY_KIND.Feed, 'https://www.pravda.com.ua/rss/view_news/') ?? ''

describe('the profile and the public view of a bot, by the service (task 25.1)', () => {
  it('tells the owner the paths of the pictures that the profile has', async () => {
    const { library } = libraryOf(
      stored({ profile: { imageKey: 'bot-images/a.jpg', coverImageKey: 'bot-images/b.jpg' } })
    )

    expect(await library.profileOf(USER, BOT)).toMatchObject({
      ok: true,
      value: { image: '/api/files/bot-images/a.jpg', coverImage: '/api/files/bot-images/b.jpg' }
    })
  })

  it('finds nothing by a text that is not an id', async () => {
    const { library } = libraryOf(stored())

    expect(await library.profileOf(USER, 'x')).toEqual({ ok: false, error: PROFILE_FAILURE.NotFound })
    expect(await library.update(USER, 'x', { description: 'y' })).toEqual({
      ok: false,
      error: PROFILE_FAILURE.NotFound
    })
    expect(await library.publicBot('x')).toBeNull()
  })

  it('shows the sources that its snapshot holds and the likes it has, none when the counts have none', async () => {
    const content = liveContentOf({
      name: 'News',
      configuration: ownerConfiguration,
      description: '',
      imageKey: null,
      coverImageKey: null,
      coverColor: null,
      sources: viewOf([
        { kind: 'feed', address: LIVE_FEED, name: 'Live', found: false },
        { kind: 'domain', address: 'site.example', name: 'Site', found: false }
      ])
    })
    const store = {
      profileOf: () => Promise.resolve(null),
      saveProfile: () => Promise.resolve({ outcome: PROFILE_SAVE.Missing, released: [] }),
      publicBot: () =>
        Promise.resolve({
          id: BOT,
          snapshot: { id: 'snapshot', status: 'public', madeAt: at, botVersion: 1, fingerprint: 'fp', content },
          channels: [],
          channelIds: [],
          profile: { ...stored().profile, published: true, publishedAt: at },
          author: { name: 'Ann', avatarKey: null }
        } as const),
      previewBot: () => Promise.resolve(null),
      reviewBot: () => Promise.resolve(null),
      publicTagKeys: () => Promise.resolve([]),
      ownerOf: () => Promise.resolve(null),
      changedByHandSince: () => Promise.resolve(false),
      claimChangeNotice: () => Promise.resolve(false),
      takeBackUpdate: () => Promise.resolve({ outcome: 'nothing-waits' as const, released: [] })
    } satisfies BotsLibraryStore
    const library = new BotsLibrary(
      store,
      { of: () => Promise.resolve(new Map()) },
      // The live sources of the library are not read for a public view
      {
        of: () => Promise.reject(new Error('the public view reads the snapshot')),
        privateFeedsOf: () => Promise.reject(new Error('the public view reads the snapshot'))
      },
      { now: () => at },
      noImages,
      noRuns,
      NEVER_REVIEWED,
      new RecordingAdminNotices()
    )

    const view = await library.publicBot(BOT)

    expect(view?.likes).toBe(0)
    expect(view?.settings.sources.map(({ name }) => name)).toEqual(['Live', 'Site'])
  })
})

describe('the public page of a bot, for a manager of it (task I-233)', () => {
  const MAX = { id: USER, language: 'uk', timeZone: 'Europe/Kyiv', by: 'max', botAccess: 'manager' } as never
  const OWNER = { id: USER } as never
  const profile = (published: boolean, anonymous = false, review: string = BOT_REVIEW_STATE.None): never =>
    ({ botId: BOT, published, anonymous, review }) as never

  /** A library that answers the profiles in turn: the one before a change, and the one after. */
  const libraryOf = (...profiles: unknown[]): { library: BotsLibrary; asked: string[] } => {
    const asked: string[] = []
    const next = (): Promise<{ ok: true; value: unknown }> => Promise.resolve({ ok: true, value: profiles.shift() })
    return {
      asked,
      library: {
        profileOf: (userId: string) => {
          asked.push(`profile ${userId}`)
          return next()
        },
        update: (userId: string) => {
          asked.push(`update ${userId}`)
          return next()
        },
        updateSnapshot: (userId: string) => {
          asked.push(`snapshot ${userId}`)
          return next()
        },
        takeBackUpdate: (userId: string) => {
          asked.push(`take back ${userId}`)
          return next()
        },
        previewOf: () => Promise.resolve({ name: 'News' }),
        previewRuns: () => Promise.resolve({ runs: [] })
      } as unknown as BotsLibrary
    }
  }
  const noticed = (): {
    told: string[]
    notices: {
      told: (by: string, botId: string, acts: readonly string[]) => Promise<void>
      holds: () => Promise<boolean>
    }
  } => {
    const told: string[] = []
    return {
      told,
      notices: {
        told: (by, _botId, acts) => Promise.resolve(void told.push(`${by}:${acts.join('+')}`)),
        holds: () => Promise.resolve(true)
      }
    }
  }

  it('acts by the owner’s id, and tells the owner of what changed: published, the name hidden and shown, taken out, asked for again', async () => {
    const { told, notices } = noticed()
    const { library, asked } = libraryOf(
      profile(false),
      profile(true),
      profile(true),
      profile(true, true),
      profile(true, true),
      profile(true, false),
      profile(true),
      profile(false),
      profile(false, false, BOT_REVIEW_STATE.Rejected),
      profile(true, false, BOT_REVIEW_STATE.Rejected),
      profile(true),
      profile(true)
    )
    const controller = new BotProfileController(library, NO_PROFILE_IMAGES, notices)

    await controller.update(MAX, BOT, { published: true })
    await controller.update(MAX, BOT, { anonymous: true })
    await controller.update(MAX, BOT, { anonymous: false })
    await controller.update(MAX, BOT, { published: false })
    await controller.update(MAX, BOT, { published: true })
    await controller.update(MAX, BOT, { description: 'Words' })

    expect(told).toEqual([
      'max:published',
      'max:author_hidden',
      'max:author_shown',
      'max:taken_out',
      'max:published',
      'max:'
    ])
    // Every asking is by the owner's id: the manager's own account is no part of it
    expect(new Set(asked.map((line) => line.split(' ').at(-1)))).toEqual(new Set([USER]))
  })

  it('tells the owner that a manager updated the bot in the library, and nothing of what the owner does or of a view', async () => {
    const { told, notices } = noticed()
    const { library } = libraryOf(profile(true), profile(true), profile(true), profile(true))
    const controller = new BotProfileController(library, NO_PROFILE_IMAGES, notices)

    await controller.updateSnapshot(MAX, BOT)
    await controller.updateSnapshot(OWNER, BOT)
    await controller.takeBackUpdate(MAX, BOT)
    await controller.read(MAX, BOT)
    expect(await controller.preview(MAX, BOT)).toMatchObject({ name: 'News' })
    expect(await controller.previewRuns(MAX, BOT)).toMatchObject({ runs: [] })

    expect(told).toEqual(['max:library_updated'])
  })

  it('refuses a channel that may not be shown with 422 and the code of the refusal, in words of its own (I-243)', async () => {
    const { notices } = noticed()
    const refusing = (channel: string): BotsLibrary =>
      ({ update: () => Promise.resolve({ ok: false, error: { channel } }) }) as unknown as BotsLibrary

    for (const channel of Object.values(CHANNEL_REFUSAL)) {
      await expect(
        new BotProfileController(refusing(channel), NO_PROFILE_IMAGES, notices).update(OWNER, BOT, { channels: [] })
      ).rejects.toMatchObject({
        status: 422,
        response: {
          code: API_ERROR_CODE.PublicChannelRefused,
          message: expect.stringMatching(/channel|link|name/i) as string
        }
      })
    }
  })

  it('answers a picture of a bot that is not there as one that is not there, and the busy and unpublished refusals by their codes', async () => {
    const { notices } = noticed()
    const refusing = (error: unknown): BotsLibrary =>
      ({
        profileOf: () => Promise.resolve({ ok: false, error }),
        update: () => Promise.resolve({ ok: false, error })
      }) as unknown as BotsLibrary
    const controller = new BotProfileController(refusing(PROFILE_FAILURE.NotFound), NO_PROFILE_IMAGES, notices)

    await expect(controller.setImage(MAX, BOT, 'image', { image: 'aGVsbG8=' })).rejects.toThrow(NotFoundException)
    await expect(controller.removeImage(MAX, BOT, 'cover')).rejects.toThrow(NotFoundException)
    expect(() => controller.setImage(MAX, BOT, 'banner', { image: 'aGVsbG8=' })).toThrow(NotFoundException)
    for (const [failure, code] of [
      [PROFILE_FAILURE.Busy, API_ERROR_CODE.ProfileBusy],
      [PROFILE_FAILURE.NotPublished, API_ERROR_CODE.BotNotPublished],
      [PROFILE_FAILURE.UpdateWaits, API_ERROR_CODE.UpdateWaiting],
      [PROFILE_FAILURE.NoUpdateWaits, API_ERROR_CODE.NoUpdateWaiting],
      [PROFILE_FAILURE.Unreadable, API_ERROR_CODE.BotUnreadable]
    ] as const) {
      await expect(
        new BotProfileController(refusing(failure), NO_PROFILE_IMAGES, notices).update(OWNER, BOT, { description: 'x' })
      ).rejects.toMatchObject({
        response: { code }
      })
    }
  })
})

describe('the routes of the bots library (task 25.1)', () => {
  const failing = (error: unknown): BotsLibrary =>
    ({
      profileOf: () => Promise.resolve({ ok: false, error }),
      update: () => Promise.resolve({ ok: false, error })
    }) as unknown as BotsLibrary

  it('answers the owner their profile, and refuses with the status and the code of each failure', async () => {
    const profile = libraryOf(stored()).library
    const controller = new BotProfileController(profile, NO_PROFILE_IMAGES, NO_MANAGER_NOTICES)

    expect(await controller.read({ id: USER } as never, BOT)).toMatchObject({ botId: BOT, published: false })
    expect(await controller.update({ id: USER } as never, BOT, { description: 'x' })).toMatchObject({ botId: BOT })
    await expect(
      new BotProfileController(failing(PROFILE_FAILURE.NotFound), NO_PROFILE_IMAGES, NO_MANAGER_NOTICES).read(
        { id: USER } as never,
        BOT
      )
    ).rejects.toThrow(NotFoundException)
    await expect(
      new BotProfileController(failing(PROFILE_FAILURE.AuthorUnnamed), NO_PROFILE_IMAGES, NO_MANAGER_NOTICES).update(
        { id: USER } as never,
        BOT,
        {
          published: true
        }
      )
    ).rejects.toMatchObject({ response: { code: API_ERROR_CODE.AuthorNameMissing } })
    const refusal = new BotProfileController(
      failing({ refused: PUBLISH_BLOCK.BotBlocked, reason: 'Spam' }),
      NO_PROFILE_IMAGES,
      NO_MANAGER_NOTICES
    ).update({ id: USER } as never, BOT, {
      published: true
    })
    await expect(refusal).rejects.toThrow(ForbiddenException)
    await expect(refusal).rejects.toMatchObject({
      response: {
        code: API_ERROR_CODE.PublishRefused,
        message: 'An admin blocked this bot, so it cannot be published: Spam'
      }
    })
    await expect(
      new BotProfileController(
        failing({ refused: PUBLISH_BLOCK.AccountNotActive, reason: null }),
        NO_PROFILE_IMAGES,
        NO_MANAGER_NOTICES
      ).update({ id: USER } as never, BOT, { published: true })
    ).rejects.toMatchObject({ response: { message: 'This account cannot publish bots now' } })
  })

  it('answers the update of a bot in the library, and tells why it was not made (I-199)', async () => {
    const asked: string[] = []
    const answering = (error?: unknown): BotsLibrary =>
      ({
        updateSnapshot: (_user: string, botId: string) => {
          asked.push(botId)
          return Promise.resolve(error === undefined ? { ok: true, value: { botId } } : { ok: false, error })
        }
      }) as unknown as BotsLibrary
    const update = (library: BotsLibrary): Promise<unknown> =>
      Promise.resolve(
        new BotProfileController(library, NO_PROFILE_IMAGES, NO_MANAGER_NOTICES).updateSnapshot(
          { id: USER } as never,
          BOT
        )
      )

    expect(await update(answering())).toEqual({ botId: BOT })
    expect(asked).toEqual([BOT])
    await expect(update(answering(PROFILE_FAILURE.NotPublished))).rejects.toMatchObject({
      response: { code: API_ERROR_CODE.BotNotPublished }
    })
    await expect(update(answering(PROFILE_FAILURE.Unreadable))).rejects.toMatchObject({
      response: { code: API_ERROR_CODE.BotUnreadable }
    })
    await expect(update(answering(PROFILE_FAILURE.Busy))).rejects.toMatchObject({
      response: { code: API_ERROR_CODE.ProfileBusy }
    })
    await expect(update(answering(PROFILE_FAILURE.NotFound))).rejects.toThrow(NotFoundException)
  })

  it('answers the landing page its marked bots (task 25.8)', async () => {
    const landing = { cards: [] }

    expect(
      await new PublicLibraryController({ landing: () => Promise.resolve(landing) } as unknown as LibraryList).landing(
        'uk'
      )
    ).toBe(landing)
  })

  it('answers everyone a public bot, and 404 for any other', async () => {
    const joining = {} as unknown as ChannelJoin
    const view = { id: BOT } as never
    const open = new PublicBotsController({ publicBot: () => Promise.resolve(view) } as unknown as BotsLibrary, joining)
    const closed = new PublicBotsController(
      { publicBot: () => Promise.resolve(null) } as unknown as BotsLibrary,
      joining
    )

    expect(await open.read(BOT)).toBe(view)
    await expect(closed.read(BOT)).rejects.toThrow(NotFoundException)
  })

  it('sends the button of a channel on to the link that is stored for it, reading who asks from the headers, and 404 for any other (I-243)', async () => {
    const seen: unknown[] = []
    const joining = {
      join: (_bot: string, channel: string, visit: unknown) => {
        seen.push(visit)
        return Promise.resolve(channel === 'news' ? 'https://t.me/energy_news' : null)
      }
    } as unknown as ChannelJoin
    const controller = new PublicBotsController({} as unknown as BotsLibrary, joining)
    const request = (headers: Record<string, string | string[]>): never =>
      ({ method: 'GET', headers: { 'user-agent': 'Mozilla/5.0', ...headers } }) as never

    expect(await controller.joinChannel(BOT, 'news', request({}))).toEqual({ url: 'https://t.me/energy_news' })
    await controller.joinChannel(BOT, 'news', request({ 'sec-purpose': 'prefetch' }))
    await controller.joinChannel(BOT, 'news', request({ purpose: 'preview' }))
    await controller.joinChannel(BOT, 'news', request({ 'x-purpose': ['prefetch', 'other'] }))
    await expect(controller.joinChannel(BOT, 'other', request({}))).rejects.toThrow(NotFoundException)

    expect(seen).toEqual([
      { method: 'GET', userAgent: 'Mozilla/5.0', purpose: undefined },
      { method: 'GET', userAgent: 'Mozilla/5.0', purpose: 'prefetch' },
      { method: 'GET', userAgent: 'Mozilla/5.0', purpose: 'preview' },
      { method: 'GET', userAgent: 'Mozilla/5.0', purpose: 'prefetch' },
      { method: 'GET', userAgent: 'Mozilla/5.0', purpose: undefined }
    ])
  })

  it('answers everyone the runs of a public bot, and 404 for any other', async () => {
    const joining = {} as unknown as ChannelJoin
    const runs = { runs: [] }
    const open = new PublicBotsController(
      { publicRuns: () => Promise.resolve(runs) } as unknown as BotsLibrary,
      joining
    )
    const closed = new PublicBotsController(
      { publicRuns: () => Promise.resolve(null) } as unknown as BotsLibrary,
      joining
    )

    expect(await open.runs(BOT)).toBe(runs)
    await expect(closed.runs(BOT)).rejects.toThrow(NotFoundException)
  })

  it('makes the library and its reader of the counts from the database and the sources', () => {
    const providers = Reflect.getMetadata('providers', BotsLibraryModule) as {
      provide: symbol
      useFactory: (...services: unknown[]) => unknown
    }[]
    const factory = (token: symbol): ((...services: unknown[]) => unknown) | undefined =>
      providers.find(({ provide }) => provide === token)?.useFactory
    const database = {} as never

    const counts = factory(LIBRARY_COUNTS)?.(database)
    const runs = factory(LIBRARY_RUNS)?.(database)
    const review = factory(REVIEW_RULES)?.(
      database,
      { all: () => Promise.resolve([]), tagsOf: () => Promise.resolve([]) },
      { hasPaidPlan: () => Promise.resolve(false) },
      { now: () => at }
    )
    const library = factory(BOTS_LIBRARY)?.(
      database,
      counts,
      fakeSources(),
      { now: () => at },
      noImages,
      runs,
      review,
      { tellAdmins: () => Promise.resolve() }
    )

    expect(counts).toBeInstanceOf(PrismaLibraryCounts)
    expect(runs).toBeInstanceOf(PrismaLibraryRuns)
    expect(library).toBeInstanceOf(BotsLibrary)
    expect(factory(CHANNEL_JOIN)?.(library, database, { now: () => at }, { warn: () => undefined })).toBeInstanceOf(
      ChannelJoin
    )
    expect(factory(LIBRARY_LIST)?.(database, counts)).toBeInstanceOf(LibraryList)
    expect(factory(LIBRARY_LIKES)?.(database, counts, { now: () => at })).toBeInstanceOf(LibraryLikes)
    expect(review).toBeInstanceOf(ReviewRules)
    expect(factory(PICTURE_READERS)?.(database)).toBeInstanceOf(PictureReaders)
    expect(Reflect.getMetadata('controllers', BotsLibraryModule)).toContain(BotImageFilesController)
    expect(
      factory(LIBRARY_ADMIN)?.(
        database,
        counts,
        { tell: () => Promise.resolve() },
        { now: () => at },
        library,
        noImages
      )
    ).toBeInstanceOf(LibraryAdmin)
    expect(Reflect.getMetadata('controllers', BotsLibraryModule)).toContain(LibraryAdminController)
  })

  it('answers the search of the list with what the list finds (task 25.3)', async () => {
    const page = { cards: [], total: 0, page: 1, pageSize: 24, tags: [], languages: [] }
    const search = jest.fn(() => Promise.resolve(page))

    const answer = await new PublicLibraryController({ search } as unknown as LibraryList).search({
      text: 'x',
      tags: [],
      order: 'likes',
      page: 1
    })

    expect(answer).toBe(page)
    expect(search).toHaveBeenCalledWith({ text: 'x', tags: [], order: 'likes', page: 1 })
  })
})

describe('the edit of the profile in the cabinet (task 25.2)', () => {
  it('tells the page whether images can be kept, and gives the store the colour that takes the cover image away', async () => {
    const images = { available: false, discardUnused: () => Promise.resolve() }
    const { library, saved } = libraryOf(stored(), true, images)

    expect(await library.profileOf(USER, BOT)).toMatchObject({ ok: true, value: { imagesAvailable: false } })
    await library.update(USER, BOT, { coverColor: 'teal' })
    await library.update(USER, BOT, { coverColor: null })

    // The store makes the cover a colour and the file goes with the picture, in one save (the file stays while a snapshot shows it)
    expect(saved).toEqual([{ coverColor: 'teal' }, { coverColor: null }])
  })

  it('suggests the tags that other public bots use, the most used first and then by name, at most forty', async () => {
    const keys = [['news', 'ai'], ['news'], ['ai', 'zeta'], ['news', 'beta']]
    const store: BotsLibraryStore = {
      profileOf: () => Promise.resolve(null),
      saveProfile: () => Promise.resolve({ outcome: PROFILE_SAVE.Missing, released: [] }),
      publicBot: () => Promise.resolve(null),
      previewBot: () => Promise.resolve(null),
      reviewBot: () => Promise.resolve(null),
      publicTagKeys: () => Promise.resolve(keys),
      ownerOf: () => Promise.resolve(null),
      changedByHandSince: () => Promise.resolve(false),
      claimChangeNotice: () => Promise.resolve(false),
      takeBackUpdate: () => Promise.resolve({ outcome: 'nothing-waits' as const, released: [] })
    }
    const suggesting = new BotsLibrary(
      store,
      { of: () => Promise.resolve(new Map()) },
      fakeSources(),
      { now: () => at },
      noImages,
      noRuns,
      NEVER_REVIEWED,
      new RecordingAdminNotices()
    )

    expect(await suggesting.tagSuggestions(USER)).toEqual({ tags: ['news', 'ai', 'beta', 'zeta'] })
  })

  it('previews a bot of the user by the code of the public view, before it is published, and finds none of another user', async () => {
    const asked: unknown[][] = []
    const content = liveContentOf({
      name: 'News',
      configuration: ownerConfiguration,
      description: '',
      imageKey: null,
      coverImageKey: null,
      coverColor: null,
      sources: viewOf()
    })
    const store: BotsLibraryStore = {
      profileOf: () => Promise.resolve(null),
      saveProfile: () => Promise.resolve({ outcome: PROFILE_SAVE.Missing, released: [] }),
      publicBot: () => Promise.resolve(null),
      previewBot: (...call) => {
        asked.push(call)
        return Promise.resolve(
          call[0] === USER
            ? {
                id: BOT,
                snapshot: { id: BOT, status: 'waiting', madeAt: at, botVersion: 1, fingerprint: 'fp', content },
                channels: [],
                channelIds: [],
                profile: { ...stored().profile, publishedAt: at },
                author: { name: 'Ann', avatarKey: null }
              }
            : null
        )
      },
      reviewBot: () => Promise.resolve(null),
      publicTagKeys: () => Promise.resolve([]),
      ownerOf: () => Promise.resolve(null),
      changedByHandSince: () => Promise.resolve(false),
      claimChangeNotice: () => Promise.resolve(false),
      takeBackUpdate: () => Promise.resolve({ outcome: 'nothing-waits' as const, released: [] })
    }
    const library = new BotsLibrary(
      store,
      { of: () => Promise.resolve(new Map()) },
      fakeSources(),
      { now: () => at },
      noImages,
      noRuns,
      NEVER_REVIEWED,
      new RecordingAdminNotices()
    )

    expect(await library.previewOf(USER, BOT)).toMatchObject({ id: BOT, name: 'News', author: { name: 'Ann' } })
    expect(await library.previewOf('someone-else', BOT)).toBeNull()
    expect(await library.previewOf(USER, 'x')).toBeNull()
    expect(asked).toEqual([
      [USER, BOT, at, viewOf()],
      ['someone-else', BOT, at, viewOf()]
    ])
  })

  it('answers the owner the pictures, the preview and the suggestions, and 404 for a slot that is none or a bot that is not theirs', async () => {
    const profile = { botId: BOT }
    const calls: string[] = []
    const library = {
      profileOf: () => Promise.resolve({ ok: true, value: profile }),
      previewOf: (_user: string, botId: string) => Promise.resolve(botId === BOT ? { id: BOT } : null),
      previewRuns: (_user: string, botId: string) => Promise.resolve(botId === BOT ? { runs: [] } : null),
      tagSuggestions: () => Promise.resolve({ tags: ['news'] })
    } as unknown as BotsLibrary
    const images = {
      set: (_user: string, botId: string, slot: string) => {
        calls.push(`set ${slot}`)
        return Promise.resolve(botId === BOT)
      },
      remove: (_user: string, botId: string, slot: string) => {
        calls.push(`remove ${slot}`)
        return Promise.resolve(botId === BOT)
      }
    }
    const controller = new BotProfileController(library, images, NO_MANAGER_NOTICES)
    const user = { id: USER } as never

    expect(await controller.setImage(user, BOT, 'image', { image: 'AAAA' })).toBe(profile)
    expect(await controller.removeImage(user, BOT, 'cover')).toBe(profile)
    expect(await controller.preview(user, BOT)).toEqual({ id: BOT })
    expect(await controller.previewRuns(user, BOT)).toEqual({ runs: [] })
    expect(await new TagSuggestionsController(library).read(user)).toEqual({ tags: ['news'] })
    expect(calls).toEqual(['set image', 'remove cover'])
    expect(() => controller.setImage(user, BOT, 'banner', { image: 'AAAA' })).toThrow(NotFoundException)
    await expect(controller.setImage(user, 'other', 'image', { image: 'AAAA' })).rejects.toThrow(NotFoundException)
    await expect(controller.removeImage(user, 'other', 'image')).rejects.toThrow(NotFoundException)
    await expect(controller.preview(user, 'other')).rejects.toThrow(NotFoundException)
    await expect(controller.previewRuns(user, 'other')).rejects.toThrow(NotFoundException)
  })
})

describe('the channels of a bot on its public page, in the library (I-243)', () => {
  const club = { ...ownerConfiguration.destinations[0], id: 'club', channel: '-1001234567890' }
  const live = { ...ownerConfiguration, destinations: [...ownerConfiguration.destinations, club] }
  const INVITE = 'https://t.me/+AbCdEf123456'
  const channel = (
    destinationId: string,
    address: string,
    link: string | null
  ): BotWithProfile['profile']['channels'][number] =>
    ({ destinationId, address, name: 'Shown', link }) as BotWithProfile['profile']['channels'][number]

  const channelsOf = async (bot: BotWithProfile): Promise<BotProfile['channels'] | null> => {
    const result = await libraryOf(bot).library.profileOf(USER, BOT)
    return result.ok ? result.value.channels : null
  }

  it('offers the live channels with the switch, the name and the link of the ones that are on, and none of a channel that moved to another address', async () => {
    const bot = stored({
      profile: { channels: [channel('main', '@owner_channel', null), channel('club', '-1009999999999', INVITE)] }
    })

    expect(await channelsOf({ ...bot, live: { ...bot.live, configuration: live } })).toEqual([
      expect.objectContaining({ destinationId: 'main', on: true, name: 'Shown', link: null, named: true }),
      expect.objectContaining({ destinationId: 'club', on: false, name: '', link: null, named: false })
    ])

    const both = stored({
      profile: { channels: [channel('club', '-1001234567890', INVITE)] }
    })

    expect(await channelsOf({ ...both, live: { ...both.live, configuration: live } })).toEqual([
      expect.objectContaining({ destinationId: 'main', on: false }),
      expect.objectContaining({ destinationId: 'club', on: true, link: INVITE })
    ])
  })

  it('offers none of a bot whose settings this version cannot read, and refuses to switch one on', async () => {
    const bot = stored()
    const unreadable = { ...bot, live: { ...bot.live, configuration: { nothing: 'known' } } }

    expect(await channelsOf(unreadable as never)).toEqual([])
    expect(
      await libraryOf(unreadable as never).library.update(USER, BOT, { channels: [{ destinationId: 'main' }] })
    ).toEqual({
      ok: false,
      error: { channel: CHANNEL_REFUSAL.NotOffered }
    })
  })

  it('leads a button to the link stored for the channel of a public bot, and to nothing else', async () => {
    const publicOf = (channelIds: string[], links: { id: string; link: string }[] | null): unknown => ({
      channelIds,
      snapshot: { content: links === null ? null : { channels: links } }
    })
    const libraryWith = (found: unknown): BotsLibrary => {
      const { library } = libraryOf(null)
      ;(library as unknown as { store: { publicBot: () => Promise<unknown> } }).store.publicBot = () =>
        Promise.resolve(found)
      return library
    }

    expect(await libraryWith(null).channelLink(BOT, 'main')).toBeNull()
    expect(
      await libraryWith(publicOf(['main'], [{ id: 'main', link: INVITE }])).channelLink('not-an-id', 'main')
    ).toBeNull()
    expect(await libraryWith(publicOf([], [{ id: 'main', link: INVITE }])).channelLink(BOT, 'main')).toBeNull()
    expect(await libraryWith(publicOf(['main'], [])).channelLink(BOT, 'main')).toBeNull()
    expect(await libraryWith(publicOf(['main'], null)).channelLink(BOT, 'main')).toBeNull()
    expect(await libraryWith(publicOf(['main'], [{ id: 'main', link: INVITE }])).channelLink(BOT, 'main')).toBe(INVITE)
  })
})
