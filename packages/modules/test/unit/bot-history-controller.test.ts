import { NotFoundException } from '@nestjs/common'
import { BOT_HISTORY_FOR_USERS, VERSION_MAKER } from '@quaerentor/contracts'
import type { User } from '../../src/accounts/index.js'
import { BotHistory, type BotHistoryStore, type VersionRow } from '../../src/bots/application/bot-history.js'
import { BotHistoryController } from '../../src/bots/interfaces/bot-history.controller.js'
import { ownerConfiguration } from '../support/owner-configuration.js'

// The routes of a bot's history (I-204): what they answer for a user's own bot, and nothing for any other.

const ANN = '00000000-0000-4000-8000-00000000000a'
const BEN = '00000000-0000-4000-8000-00000000000b'
const BOT = '00000000-0000-4000-8000-0000000000b1'
const at = new Date('2026-12-26T10:00:00Z')

const row = (version: number, itemLimit: number): VersionRow => ({
  version,
  createdAt: at,
  author: 'user',
  changes: version === 1 ? [] : ['settings'],
  configuration: { ...ownerConfiguration, itemLimit },
  sources: [],
  sourcesChange: null
})

const store: BotHistoryStore = {
  hasBot: (userId, botId) => Promise.resolve(botId === BOT && (userId === null || userId === ANN)),
  versionsBelow: (_botId, below, count) =>
    Promise.resolve(
      [row(3, 9), row(2, 8), row(1, 7)].filter(({ version }) => below === undefined || version < below).slice(0, count)
    ),
  findVersion: (_botId, version) =>
    Promise.resolve([row(3, 9), row(2, 8), row(1, 7)].find((each) => each.version === version) ?? null),
  versionSourcesWithPrivate: () => Promise.resolve([]),
  guestIds: () => Promise.resolve(new Set()),
  runsThere: () => Promise.resolve(new Set())
}

const controller = new BotHistoryController(new BotHistory(store), true)
const closed = new BotHistoryController(new BotHistory(store), false)
const ann = { id: ANN } as User
const ben = { id: BEN } as User

describe('the routes of the history of a bot’s versions', () => {
  it('answers a page of the versions, and the page after a version', async () => {
    const page = await controller.search(ann, BOT, {})
    const older = await controller.search(ann, BOT, { after: 2 })

    expect(page.versions.map(({ version, maker }) => [version, maker])).toEqual([
      [3, VERSION_MAKER.User],
      [2, VERSION_MAKER.User],
      [1, VERSION_MAKER.Unknown]
    ])
    expect(older.versions.map(({ version }) => version)).toEqual([1])
  })

  it('opens a version, and finds none of what is not a version number of the bot', async () => {
    expect((await controller.get(ann, BOT, '2')).changes[0]).toMatchObject({ area: 'limits' })
    for (const version of ['0', '-1', 'abc', '2.5', '2147483648', '9999999999', '4']) {
      await expect(controller.get(ann, BOT, version)).rejects.toBeInstanceOf(NotFoundException)
    }
  })

  it('finds nothing of another user’s bot, or of a bot that is not there', async () => {
    await expect(controller.search(ben, BOT, {})).rejects.toBeInstanceOf(NotFoundException)
    await expect(controller.get(ben, BOT, '2')).rejects.toBeInstanceOf(NotFoundException)
    await expect(controller.search(ann, 'not-an-id', {})).rejects.toBeInstanceOf(NotFoundException)
  })

  it('answers a user nothing, of the bot that is their own too, while the history is closed to users (I-222)', () => {
    expect(() => closed.search(ann, BOT, {})).toThrow(NotFoundException)
    expect(() => closed.search(ann, BOT, { after: 2 })).toThrow(NotFoundException)
    expect(() => closed.get(ann, BOT, '2')).toThrow(NotFoundException)
  })

  it('keeps the switch of the contracts closed for now, and reads the history of the admin area as before', async () => {
    expect(BOT_HISTORY_FOR_USERS).toBe(false)
    const history = new BotHistory(store)

    expect((await history.page(null, BOT, undefined))?.versions).toHaveLength(3)
    expect((await history.detail(null, BOT, 2))?.version).toBe(2)
  })
})
