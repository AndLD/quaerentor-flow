import { ForbiddenException, NotFoundException } from '@nestjs/common'
import { API_ERROR_CODE, BOT_REVIEW_STATE, PUBLISH_BLOCK } from '@quaerentor/contracts'
import { BOTS_LIBRARY, BotsLibrary, PROFILE_FAILURE } from '../../../src/bots-library/application/bots-library.js'
import type { BotsLibraryStore, BotWithProfile } from '../../../src/bots-library/application/bots-library-store.js'
import { LIBRARY_COUNTS } from '../../../src/bots-library/application/library-counts.js'
import { BotsLibraryModule } from '../../../src/bots-library/bots-library.module.js'
import { PrismaLibraryCounts } from '../../../src/bots-library/infrastructure/prisma-library-counts.js'
import {
  BotProfileController,
  PublicBotsController
} from '../../../src/bots-library/interfaces/bots-library.controller.js'

const at = new Date('2026-12-24T10:00:00Z')
const BOT = '00000000-0000-4000-8000-0000000000b1'
const USER = '00000000-0000-4000-8000-00000000000a'

const stored = (
  change: { owner?: Partial<BotWithProfile['owner']>; profile?: Partial<BotWithProfile['profile']> } = {}
): BotWithProfile => ({
  botId: BOT,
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
    ...change.profile
  },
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

function libraryOf(bot: BotWithProfile | null, saves = true): { library: BotsLibrary; saved: unknown[] } {
  const saved: unknown[] = []
  const store: BotsLibraryStore = {
    profileOf: () => Promise.resolve(bot),
    saveProfile: (_user, _bot, change) => {
      saved.push(change)
      return Promise.resolve(saves)
    },
    publicBot: () => Promise.resolve(null)
  }
  const counts = { of: () => Promise.resolve(new Map()) }
  return { library: new BotsLibrary(store, counts, { of: () => Promise.resolve([]) }, { now: () => at }), saved }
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

    expect(off.saved).toEqual([{ published: true, publishedAt: at }])
    expect(on.saved).toEqual([{ published: true }])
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
    const controller = new BotProfileController(profile)

    expect(await controller.read({ id: USER } as never, BOT)).toMatchObject({ botId: BOT, published: false })
    expect(await controller.update({ id: USER } as never, BOT, { description: 'x' })).toMatchObject({ botId: BOT })
    await expect(
      new BotProfileController(failing(PROFILE_FAILURE.NotFound)).read({ id: USER } as never, BOT)
    ).rejects.toThrow(NotFoundException)
    await expect(
      new BotProfileController(failing(PROFILE_FAILURE.AuthorUnnamed)).update({ id: USER } as never, BOT, {
        published: true
      })
    ).rejects.toMatchObject({ response: { code: API_ERROR_CODE.AuthorNameMissing } })
    const refusal = new BotProfileController(failing({ refused: PUBLISH_BLOCK.BotBlocked, reason: 'Spam' })).update(
      { id: USER } as never,
      BOT,
      {
        published: true
      }
    )
    await expect(refusal).rejects.toThrow(ForbiddenException)
    await expect(refusal).rejects.toMatchObject({
      response: {
        code: API_ERROR_CODE.PublishRefused,
        message: 'An admin blocked this bot, so it cannot be published: Spam'
      }
    })
    await expect(
      new BotProfileController(failing({ refused: PUBLISH_BLOCK.AccountNotActive, reason: null })).update(
        { id: USER } as never,
        BOT,
        { published: true }
      )
    ).rejects.toMatchObject({ response: { message: 'This account cannot publish bots now' } })
  })

  it('answers everyone a public bot, and 404 for any other', async () => {
    const view = { id: BOT } as never
    const open = new PublicBotsController({ publicBot: () => Promise.resolve(view) } as unknown as BotsLibrary)
    const closed = new PublicBotsController({ publicBot: () => Promise.resolve(null) } as unknown as BotsLibrary)

    expect(await open.read(BOT)).toBe(view)
    await expect(closed.read(BOT)).rejects.toThrow(NotFoundException)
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
    const library = factory(BOTS_LIBRARY)?.(database, counts, { of: () => Promise.resolve([]) }, { now: () => at })

    expect(counts).toBeInstanceOf(PrismaLibraryCounts)
    expect(library).toBeInstanceOf(BotsLibrary)
  })
})
