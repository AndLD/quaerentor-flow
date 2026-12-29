import { randomUUID } from 'node:crypto'
import { NotFoundException } from '@nestjs/common'
import { BOT_READERS_SHOWN, botReadersSchema } from '@quaerentor/contracts'
import type { BotHolding } from '../../src/bot-access/index.js'
import type { CookieRequest } from '../../src/accounts/index.js'
import { createDatabase, type Database, migrateDatabase } from '../../src/database/index.js'
import { createReaderAdmin, ReaderLinks, ReaderRule } from '../../src/readers/index.js'
import { PrismaReaderRepository } from '../../src/readers/infrastructure/prisma-reader-repository.js'
import { BotReadersController } from '../../src/readers/interfaces/bot-readers.controller.js'
import { SymmetricSecretCipher } from '../../src/secrets/index.js'
import { createTestDatabase } from './support/test-database.js'

const now = new Date('2026-12-29T10:00:00Z')
const clock = { now: (): Date => now }
const ID = (n: number): string => String(7_200_000_000 + n)
const OWNER = '00000000-0000-4000-8000-0000000000a1'
const NO_PERMISSION = '00000000-0000-4000-8000-0000000000a2'
const GUEST = '00000000-0000-4000-8000-0000000000a3'
const BOT = '00000000-0000-4000-8000-0000000000b1'
const ELSEWHERE = '00000000-0000-4000-8000-0000000000b2'

describe("the controller of a bot's readers, over a real store (task 27.4)", () => {
  let database: Database
  let drop: () => Promise<void>
  let controller: BotReadersController
  let permitted: Set<string>
  let secondFactor = true
  const REQUEST = { headers: { cookie: 'flow_session=secret' } } as unknown as CookieRequest
  const holder = (id: string, by?: string): BotHolding => ({ id, language: 'uk', timeZone: 'UTC', ...(by && { by }) })
  const reader = (n: number, state = 'active'): Promise<unknown> =>
    database.telegramReader.create({
      data: {
        telegramId: BigInt(ID(n)),
        nickname: `nick${String(n)}`,
        name: `Name ${String(n)}`,
        language: 'uk',
        state,
        stateAt: now,
        joinedAt: new Date(now.getTime() + n * 1000)
      }
    })

  beforeAll(async () => {
    const test = await createTestDatabase('bot_readers_controller')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    permitted = new Set([OWNER])
    const links = new ReaderLinks(
      new PrismaReaderRepository(database),
      new SymmetricSecretCipher(Buffer.alloc(32, 5).toString('base64url')),
      'flow_bot',
      'https://flow.example',
      clock,
      randomUUID
    )
    controller = new BotReadersController(
      createReaderAdmin(database, clock),
      links,
      new ReaderRule((ownerId) => Promise.resolve(permitted.has(ownerId))),
      { hasSecondFactor: () => Promise.resolve(secondFactor) }
    )
    for (const [id, email, language] of [
      [OWNER, 'owner@example.com', 'de'],
      [NO_PERMISSION, 'plain@example.com', 'en'],
      [GUEST, 'guest@example.com', 'en']
    ] as const) {
      await database.user.create({ data: { id, email, language, timeZone: 'UTC', createdAt: now } })
    }
    for (const [id, userId] of [
      [BOT, OWNER],
      [ELSEWHERE, OWNER]
    ] as const) {
      await database.bot.create({
        data: {
          id,
          userId,
          name: id === BOT ? 'Mine' : 'Elsewhere',
          state: 'active',
          version: 1,
          createdAt: now,
          updatedAt: now
        }
      })
    }
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('answers the owner with the readers of the bot in any state, the language of their pages, and the working links of this bot alone', async () => {
    await reader(1)
    await reader(2, 'stopped')
    await reader(3)
    for (const [n, botId] of [
      [1, BOT],
      [2, BOT],
      [3, ELSEWHERE]
    ] as const)
      await database.readerBot.create({ data: { telegramId: BigInt(ID(n)), botId, addedAt: now } })
    const make = (id: string, botId: string, language: string, cancelledAt: Date | null): Promise<unknown> =>
      database.readerLink.create({
        data: {
          id,
          digest: `digest-${id}`,
          sealedCode: 'sealed',
          botId,
          language,
          createdBy: OWNER,
          createdAt: now,
          cancelledAt
        }
      })
    await make('00000000-0000-4000-8000-0000000000c1', BOT, 'uk', null)
    await make('00000000-0000-4000-8000-0000000000c2', BOT, 'en', now)
    await make('00000000-0000-4000-8000-0000000000c3', ELSEWHERE, 'uk', null)

    const card = botReadersSchema.parse(await controller.read(holder(OWNER), BOT, REQUEST))
    expect(card.language).toBe('de')
    expect(card.readers.map((each) => [each.telegramId, each.state])).toEqual([
      [ID(2), 'stopped'],
      [ID(1), 'active']
    ])
    expect(card.links).toEqual([{ id: '00000000-0000-4000-8000-0000000000c1', language: 'uk' }])
    // Of a reader's bots only this one is given: the others are not the card's
    expect(card.readers.flatMap((each) => each.bots.map((held) => held.id))).toEqual([BOT, BOT])
    expect(card.more).toBe(false)
  })

  it('answers a guest, who acts under the owner’s name, and an owner without the permission as for a bot that is not there', async () => {
    await expect(Promise.resolve(controller.read(holder(OWNER, GUEST), BOT, REQUEST))).rejects.toBeInstanceOf(
      NotFoundException
    )
    await expect(Promise.resolve(controller.read(holder(NO_PERMISSION), BOT, REQUEST))).rejects.toBeInstanceOf(
      NotFoundException
    )
    // The permission is read again at each call
    permitted.delete(OWNER)
    await expect(Promise.resolve(controller.read(holder(OWNER), BOT, REQUEST))).rejects.toBeInstanceOf(
      NotFoundException
    )
    permitted.add(OWNER)
    await expect(Promise.resolve(controller.read(holder(OWNER), BOT, REQUEST))).resolves.toBeDefined()
    // A session that did not pass the authenticator's challenge, which the admin area refuses, reads nothing here either
    secondFactor = false
    await expect(Promise.resolve(controller.read(holder(OWNER), BOT, REQUEST))).rejects.toBeInstanceOf(
      NotFoundException
    )
    secondFactor = true
  })

  it('begins a link in English for an owner whose pages are in a language the service’s bot does not speak', async () => {
    const odd = '00000000-0000-4000-8000-0000000000a4'
    await database.user.create({
      data: { id: odd, email: 'odd@example.com', language: 'xx', timeZone: 'UTC', createdAt: now }
    })
    permitted.add(odd)
    await database.bot.create({
      data: {
        id: '00000000-0000-4000-8000-0000000000b3',
        userId: odd,
        name: 'Odd',
        state: 'active',
        version: 1,
        createdAt: now,
        updatedAt: now
      }
    })
    const card = botReadersSchema.parse(
      await controller.read(holder(odd), '00000000-0000-4000-8000-0000000000b3', REQUEST)
    )
    expect(card.language).toBe('en')
  })

  it('lists no more than the card shows, and says there are more', async () => {
    for (let n = 100; n < 100 + BOT_READERS_SHOWN + 2; n++) {
      await reader(n)
      await database.readerBot.create({ data: { telegramId: BigInt(ID(n)), botId: BOT, addedAt: now } })
    }
    const card = botReadersSchema.parse(await controller.read(holder(OWNER), BOT, REQUEST))
    expect(card.readers).toHaveLength(BOT_READERS_SHOWN)
    expect(card.more).toBe(true)
  })
})
