import { jest } from '@jest/globals'
import { ConflictException, ForbiddenException, NotFoundException, UnprocessableEntityException } from '@nestjs/common'
import { API_ERROR_CODE, COPY_LIMIT, type PublicBot } from '@quaerentor/contracts'
import { failed, succeeded, UNLIMITED } from '@quaerentor/kernel'
import { BOT_COPIER, BotCopier, COPY_FAILURE } from '../../../src/bots-library/application/bot-copier.js'
import { BotsLibraryModule } from '../../../src/bots-library/bots-library.module.js'
import { CopyBotController } from '../../../src/bots-library/interfaces/bots-library.controller.js'
import { publicBotOf } from '../../../src/bots-library/application/public-view.js'
import type { CopyStore } from '../../../src/bots-library/application/copy-store.js'
import { liveContentOf } from '../../../src/bots-library/application/snapshot-content.js'
import { recordOf } from './marked-record.js'
import { ownerConfiguration } from '../../support/owner-configuration.js'
import { viewOf } from '../../support/sources-view.js'

const at = new Date('2026-12-24T10:00:00Z')
const BOT = '00000000-0000-4000-8000-0000000000b1'
const COPY = '00000000-0000-4000-8000-0000000000b2'
const BOB = { id: '00000000-0000-4000-8000-00000000000b', language: 'uk', timeZone: 'Europe/Kyiv' }

const view = (): PublicBot => {
  const { record } = recordOf(false)
  return publicBotOf({
    ...record,
    content: liveContentOf({
      name: 'Space news',
      configuration: ownerConfiguration,
      description: 'What happens above us',
      imageKey: null,
      coverImageKey: null,
      coverColor: null,
      sources: viewOf()
    })
  })
}

function copierWith(change: {
  bot?: PublicBot | null
  owner?: string | null
  create?: () => Promise<unknown>
  read?: () => boolean[]
  usage?: { botsUsed: number; bots: number | typeof UNLIMITED; topicsPerBot: number | typeof UNLIMITED }
}): { copier: BotCopier; record: jest.Mock; attach: jest.Mock } {
  const record = jest.fn(() => Promise.resolve())
  const attach = jest.fn(() => Promise.resolve())
  const reads = [...(change.read?.() ?? [])]
  const { usage = { botsUsed: 0, bots: UNLIMITED, topicsPerBot: UNLIMITED } } = change
  const copier = new BotCopier(
    { publicBot: () => Promise.resolve(change.bot === undefined ? view() : change.bot) },
    {
      createCopy: change.create ?? (() => Promise.resolve(succeeded({}))),
      recordSources: () => Promise.resolve(true),
      read: () => Promise.resolve(reads.shift() === true ? succeeded({}) : failed('not-found'))
    } as never,
    {
      usageOf: () =>
        Promise.resolve({ botsUsed: usage.botsUsed, limits: { bots: usage.bots, topicsPerBot: usage.topicsPerBot } })
    } as never,
    { entriesOf: () => Promise.resolve([]), attach },
    { ownerOf: () => Promise.resolve(change.owner ?? null), record } satisfies CopyStore,
    { now: () => at },
    () => COPY
  )
  return { copier, record, attach }
}

describe('the copy of a public bot, with the stores faked (task 25.6)', () => {
  it('makes the id of the new bot itself when the page sent none', async () => {
    const { copier, record } = copierWith({})

    expect(await copier.copy(BOB, BOT)).toEqual(succeeded({ botId: COPY }))
    expect(record).toHaveBeenCalledWith({ copyBotId: COPY, sourceBotId: BOT, userId: BOB.id, createdAt: at })
  })

  it('finishes what an earlier press began, when the bot of its id is there already', async () => {
    const create = jest.fn(() => Promise.resolve(succeeded({})))
    const { copier, record, attach } = copierWith({ create, read: () => [true] })

    expect(await copier.copy(BOB, BOT, COPY)).toEqual(succeeded({ botId: COPY }))
    expect(create).not.toHaveBeenCalled()
    expect(record).toHaveBeenCalledTimes(1)
    expect(attach).toHaveBeenCalledTimes(1)
  })

  it('takes a refusal of the plan for the first press when the bot of its id appeared meanwhile', async () => {
    const { copier } = copierWith({
      create: () => Promise.resolve(failed({ limit: 'bots' })),
      read: () => [false, true]
    })

    expect(await copier.copy(BOB, BOT, COPY)).toEqual(succeeded({ botId: COPY }))
  })

  it('takes a failure of the store for the first press when the bot of its id is there, and throws it otherwise', async () => {
    const boom = new Error('duplicate key')
    const met = copierWith({ create: () => Promise.reject(boom), read: () => [false, true] })
    const alone = copierWith({ create: () => Promise.reject(boom), read: () => [false, false] })

    expect(await met.copier.copy(BOB, BOT, COPY)).toEqual(succeeded({ botId: COPY }))
    await expect(alone.copier.copy(BOB, BOT, COPY)).rejects.toBe(boom)
  })

  it('refuses a bot that a feed over HTTP would make, as one that cannot be copied', async () => {
    const { copier, record } = copierWith({ create: () => Promise.resolve(failed('insecure-feed')) })

    expect(await copier.copy(BOB, BOT, COPY)).toEqual(failed(COPY_FAILURE.NotCopyable))
    expect(record).not.toHaveBeenCalled()
  })

  it('tells nothing of a bot that is not public, and refuses the owner and the plan', async () => {
    expect(await copierWith({ bot: null }).copier.check(BOB.id, BOT)).toBeNull()
    expect(await copierWith({ owner: BOB.id }).copier.copy(BOB, BOT)).toEqual(failed(COPY_FAILURE.Own))
    const { copier } = copierWith({ usage: { botsUsed: 1, bots: 1, topicsPerBot: 2 } })

    expect(await copier.check(BOB.id, BOT)).toMatchObject({
      own: false,
      fits: false,
      breaches: [
        { limit: COPY_LIMIT.Bots, needed: 2, allowed: 1 },
        { limit: COPY_LIMIT.TopicsPerBot, needed: ownerConfiguration.topics.length, allowed: 2 }
      ]
    })
  })
})

describe('the routes of the copy (task 25.6)', () => {
  const answer = (copy: unknown, check: unknown = null): CopyBotController =>
    new CopyBotController({ copy: () => Promise.resolve(copy), check: () => Promise.resolve(check) } as never)

  it('answers the check, and 404 for a bot that is not public', async () => {
    const check = { name: 'x', own: false, fits: true, breaches: [] }

    expect(await answer(null, check).check({ id: BOB.id } as never, BOT)).toBe(check)
    await expect(answer(null).check({ id: BOB.id } as never, BOT)).rejects.toThrow(NotFoundException)
  })

  it('answers the copy, and each refusal by its own HTTP error and code', async () => {
    const press = (result: unknown): Promise<unknown> => Promise.resolve(answer(result).copy(BOB as never, BOT, {}))
    const code = async (result: unknown): Promise<unknown> =>
      press(result).catch((error: unknown) => (error as { getResponse: () => { code?: string } }).getResponse().code)

    expect(await press(succeeded({ botId: COPY }))).toEqual({ botId: COPY })
    await expect(press(failed(COPY_FAILURE.NotFound))).rejects.toThrow(NotFoundException)
    await expect(press(failed(COPY_FAILURE.Own))).rejects.toThrow(ConflictException)
    await expect(press(failed(COPY_FAILURE.NotCopyable))).rejects.toThrow(UnprocessableEntityException)
    await expect(press(failed({ limit: 'bots' }))).rejects.toThrow(ForbiddenException)
    expect(await code(failed(COPY_FAILURE.Own))).toBe(API_ERROR_CODE.OwnBotCopy)
    expect(await code(failed(COPY_FAILURE.NotCopyable))).toBe(API_ERROR_CODE.BotNotCopyable)
    expect(await code(failed({ limit: 'topicsPerBot' }))).toBe(API_ERROR_CODE.TopicLimit)
  })

  it('makes the copier from the library, the bots, the limits, the sources and the database', () => {
    const providers = Reflect.getMetadata('providers', BotsLibraryModule) as {
      provide: symbol
      useFactory: (...services: unknown[]) => unknown
    }[]
    const factory = providers.find(({ provide }) => provide === BOT_COPIER)?.useFactory

    expect(factory?.({}, {}, {}, {}, {}, { now: () => at })).toBeInstanceOf(BotCopier)
  })
})
