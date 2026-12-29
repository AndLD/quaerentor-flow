import { randomUUID } from 'node:crypto'
import { ConflictException, NotFoundException } from '@nestjs/common'
import { type AdminReader, API_ERROR_CODE, AUDIT_ACTION, PERMISSION, type Permission } from '@quaerentor/contracts'
import { auditedOf, type AuditedCall } from '../../src/access/index.js'
import type { User } from '../../src/accounts/index.js'
import type { Answer } from '../../src/nest/index.js'
import { createDatabase, type Database, migrateDatabase } from '../../src/database/index.js'
import { ReaderLinks, createReaderAdmin } from '../../src/readers/index.js'
import { PrismaReaderDeliveryRepository } from '../../src/publishing/infrastructure/prisma-reader-delivery-repository.js'
import { PrismaReaderRepository } from '../../src/readers/infrastructure/prisma-reader-repository.js'
import { ReadersAdminController } from '../../src/readers/interfaces/readers-admin.controller.js'
import { SymmetricSecretCipher } from '../../src/secrets/index.js'
import { createTestDatabase } from './support/test-database.js'

const now = new Date('2026-12-29T10:00:00Z')
const clock = { now: (): Date => now }
const ID = (n: number): string => String(7_100_000_000 + n)
const ADMIN = '00000000-0000-4000-8000-0000000000a1'
const OTHER = '00000000-0000-4000-8000-0000000000a2'
const ACCOUNT = '00000000-0000-4000-8000-0000000000a3'
const BOT = '00000000-0000-4000-8000-0000000000b1'
const OTHER_BOT = '00000000-0000-4000-8000-0000000000b2'
const READ: readonly Permission[] = [PERMISSION.ReadersView]
const WITH_USERS: readonly Permission[] = [PERMISSION.ReadersView, PERMISSION.UsersView]
const admin = { id: ADMIN } as User

describe('the controller of the readers page, over a real store', () => {
  let database: Database
  let drop: () => Promise<void>
  let controller: ReadersAdminController
  const withService = (botName: string): ReadersAdminController =>
    new ReadersAdminController(
      createReaderAdmin(database, clock),
      new ReaderLinks(
        new PrismaReaderRepository(database),
        new SymmetricSecretCipher(Buffer.alloc(32, 5).toString('base64url')),
        botName,
        'https://flow.example',
        clock,
        randomUUID
      )
    )
  const reader = (n: number, state = 'active', more: Record<string, unknown> = {}): Promise<unknown> =>
    database.telegramReader.create({
      data: {
        telegramId: BigInt(ID(n)),
        nickname: `nick${String(n)}`,
        name: `Name ${String(n)}`,
        language: 'uk',
        state,
        stateAt: now,
        joinedAt: new Date(now.getTime() + n * 1000),
        ...more
      }
    })
  const refused = async (call: Answer<unknown>): Promise<unknown> =>
    Promise.resolve(call).then(
      () => null,
      (error: unknown) => error
    )

  beforeAll(async () => {
    const test = await createTestDatabase('reader_admin')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    controller = withService('flow_bot')
    for (const [id, email, name, language] of [
      [ADMIN, 'admin@example.com', 'Ada Admin', 'de'],
      [OTHER, 'other@example.com', null, 'en'],
      [ACCOUNT, 'account@example.com', null, 'ru']
    ] as const) {
      await database.user.create({ data: { id, email, name, language, timeZone: 'UTC', createdAt: now } })
    }
    await database.bot.create({
      data: {
        id: BOT,
        userId: ADMIN,
        name: 'Mine',
        state: 'active',
        version: 1,
        language: 'uk',
        createdAt: now,
        updatedAt: now
      }
    })
    await database.bot.create({
      data: {
        id: OTHER_BOT,
        userId: OTHER,
        name: 'Theirs',
        state: 'active',
        version: 1,
        createdAt: now,
        updatedAt: now
      }
    })
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('lists the readers and the people who joined their own chat, filtered, a page at a time, the emails to those who may read users', async () => {
    for (let n = 1; n <= 22; n++) await reader(n)
    await reader(30, 'stopped')
    await reader(31, 'removed', { wantsBack: true })
    await database.readerBot.create({ data: { telegramId: BigInt(ID(1)), botId: BOT, addedAt: now } })
    await database.telegramChat.create({
      data: { userId: ACCOUNT, chatId: BigInt(ID(40)), name: 'Chat only', joinedAt: now }
    })
    await database.telegramChat.create({ data: { userId: OTHER, chatId: BigInt(ID(2)), name: 'Chat', joinedAt: now } })

    const first = await controller.search({}, READ)
    expect(first.readers).toHaveLength(20)
    expect(first.next).not.toBeNull()
    const second = await controller.search({ after: first.next ?? undefined }, READ)
    expect(second.next).toBeNull()
    expect(first.readers.length + second.readers.length).toBe(25)
    const all = [...first.readers, ...second.readers]
    expect(new Set(all.map((each) => each.telegramId)).size).toBe(25)
    const find = (n: number): AdminReader | undefined => all.find((each) => each.telegramId === ID(n))
    expect(find(40)).toMatchObject({ state: 'none', nickname: null, account: { id: ACCOUNT, email: null } })
    expect(find(1)?.bots).toEqual([{ id: BOT, name: 'Mine', language: 'uk' }])
    // The reader whose chat is joined has the account's language
    expect(find(2)).toMatchObject({ languageOfAccount: true, language: 'en' })
    expect(find(31)).toMatchObject({ state: 'removed', wantsBack: true, stateAt: now.toISOString() })

    const ids = async (body: object, held: readonly Permission[] = READ): Promise<string[]> =>
      (await controller.search(body, held)).readers.map((each) => each.telegramId)
    expect(await ids({ state: 'stopped' })).toEqual([ID(30)])
    expect(await ids({ account: 'with' })).toEqual([ID(2), ID(40)])
    expect(await ids({ botId: BOT })).toEqual([ID(1)])
    expect(await ids({ accountId: ACCOUNT })).toEqual([ID(40)])
    expect(await ids({ search: 'nick30' })).toEqual([ID(30)])
    expect(await ids({ search: ID(31) })).toEqual([ID(31)])
    expect(await ids({ search: '9999999999999999999' })).toEqual([])
    expect(await ids({ search: '100%' })).toEqual([])
    expect(await ids({ search: 'account@example' })).toEqual([])
    expect(await ids({ search: 'account@example' }, WITH_USERS)).toEqual([ID(40)])
    expect((await controller.search({ accountId: ACCOUNT }, WITH_USERS)).readers[0]?.account?.email).toBe(
      'account@example.com'
    )
    expect(await ids({ account: 'without', state: 'active', botId: BOT })).toEqual([ID(1)])
  })

  it('lists the admin’s own bots with their language, and the language of their pages', async () => {
    expect(await controller.bots(admin)).toEqual({ bots: [{ id: BOT, name: 'Mine', language: 'uk' }], language: 'de' })
    expect((await controller.bots({ id: randomUUID() } as User)).language).toBe('en')
    // A bot not saved since its language was kept has none
    expect((await controller.bots({ id: OTHER } as User)).bots).toEqual([
      { id: OTHER_BOT, name: 'Theirs', language: null }
    ])
  })

  it('makes, lists, shows and cancels links, never a link of another admin’s bot, and tells who made one by name, the email to those who may read users', async () => {
    const made = await controller.makeLink({ botId: BOT, language: 'pl' }, admin, READ)
    expect(made).toMatchObject({ botName: 'Mine', language: 'pl', botLanguage: 'uk', madeBy: 'Ada Admin', came: 0 })
    expect(made.siteUrl).toMatch(/^https:\/\/flow\.example\/pl\/invite\/[\w-]{43}$/)
    const service = await controller.makeLink({ language: 'en' }, { id: OTHER } as User, READ)
    expect(service).toMatchObject({ botId: null, madeBy: null })
    expect((await controller.makeLink({ language: 'en' }, { id: OTHER } as User, WITH_USERS)).madeBy).toBe(
      'other@example.com'
    )
    expect(await refused(controller.makeLink({ botId: OTHER_BOT, language: 'en' }, admin, READ))).toBeInstanceOf(
      NotFoundException
    )
    const listed = (await controller.listLinks(READ)).links
    expect(listed.map((each) => each.id)).toEqual(expect.arrayContaining([made.id, service.id]))
    expect(JSON.stringify(listed)).not.toContain('other@example.com')
    expect((await controller.listLinks(WITH_USERS)).links.some((each) => each.madeBy === 'other@example.com')).toBe(
      true
    )
    expect((await controller.showLink(made.id, READ)).telegramUrl).toBe(made.telegramUrl)
    expect(await refused(controller.showLink('not-an-id', READ))).toBeInstanceOf(NotFoundException)
    expect(await controller.cancelLink(made.id)).toEqual({ cancelled: true })
    expect(await refused(controller.cancelLink(made.id))).toBeInstanceOf(NotFoundException)
    expect(await refused(controller.cancelLink('nope'))).toBeInstanceOf(NotFoundException)
    expect(await refused(controller.showLink(made.id, READ))).toBeInstanceOf(NotFoundException)
    expect((await controller.listLinks(READ)).links.find((each) => each.id === made.id)?.cancelledAt).not.toBeNull()
    // The service has no Telegram bot: no link leads anywhere
    const none = await refused(withService('').makeLink({ language: 'en' }, admin, READ))
    expect(none).toBeInstanceOf(ConflictException)
    expect((none as ConflictException).getResponse()).toMatchObject({ code: API_ERROR_CODE.ReaderNoServiceBot })
  })

  it('adds, takes out, removes, adds back, changes the language of and deletes a reader, with the HTTP error of each refusal', async () => {
    await database.telegramReader.deleteMany()
    await database.telegramChat.deleteMany()
    await reader(1)
    await reader(2, 'stopped')
    await reader(3, 'removed', { stoppedWhileRemoved: true })
    await reader(4)
    await database.telegramChat.create({
      data: { userId: ACCOUNT, chatId: BigInt(ID(4)), name: 'Chat', joinedAt: now }
    })
    const code = async (call: Answer<unknown>): Promise<unknown> => {
      const error = await refused(call)
      return error instanceof ConflictException ? (error.getResponse() as { code: string }).code : error?.constructor
    }

    expect((await controller.addBot(ID(1), BOT, admin, READ)).bots).toHaveLength(1)
    expect(await code(controller.addBot(ID(2), BOT, admin, READ))).toBe(API_ERROR_CODE.ReaderNotActive)
    expect(await code(controller.addBot(ID(1), OTHER_BOT, admin, READ))).toBe(NotFoundException)
    expect(await code(controller.addBot(ID(99), BOT, admin, READ))).toBe(NotFoundException)
    expect(await code(controller.addBot('abc', BOT, admin, READ))).toBe(NotFoundException)
    expect(await code(controller.addBot(ID(1), 'abc', admin, READ))).toBe(NotFoundException)
    // A person who only joined their own chat is no reader to add
    await database.telegramChat.create({ data: { userId: OTHER, chatId: BigInt(ID(5)), name: 'Chat', joinedAt: now } })
    expect(await code(controller.addBot(ID(5), BOT, admin, READ))).toBe(API_ERROR_CODE.ReaderNotActive)
    // The owner alone takes a reader out of a bot
    await database.readerBot.create({ data: { telegramId: BigInt(ID(1)), botId: OTHER_BOT, addedAt: now } })
    expect(await code(controller.takeBot(ID(1), OTHER_BOT, admin, READ))).toBe(NotFoundException)
    expect((await controller.takeBot(ID(1), BOT, admin, READ)).bots.map((bot) => bot.id)).toEqual([OTHER_BOT])
    expect(await code(controller.takeBot(ID(99), BOT, admin, READ))).toBe(NotFoundException)

    expect((await controller.remove(ID(1), READ)).state).toBe('removed')
    expect((await controller.remove(ID(1), READ)).state).toBe('removed')
    expect(await code(controller.remove(ID(99), READ))).toBe(NotFoundException)
    expect(await code(controller.addBack(ID(99), READ))).toBe(NotFoundException)
    expect(await createReaderAdmin(database, clock).one(ID(99), true)).toBeNull()
    expect((await controller.addBack(ID(1), READ)).state).toBe('active')
    expect(await code(controller.addBack(ID(1), READ))).toBe(API_ERROR_CODE.ReaderNotRemoved)
    // A person who stopped while removed comes back stopped
    expect((await controller.addBack(ID(3), READ)).state).toBe('stopped')
    expect((await controller.remove(ID(2), READ)).stoppedWhileRemoved).toBe(true)

    expect((await controller.changeLanguage(ID(1), { language: 'fr' }, READ)).language).toBe('fr')
    expect(await code(controller.changeLanguage(ID(4), { language: 'fr' }, READ))).toBe(API_ERROR_CODE.ReaderHasAccount)
    expect(await code(controller.changeLanguage(ID(99), { language: 'fr' }, READ))).toBe(NotFoundException)

    // What was sent to the person goes with the record, and what was sent to another does not (task 27.6)
    const RUN = '00000000-0000-4000-8000-0000000000c1'
    await database.readerDelivery.createMany({
      data: [1, 2].map((n) => ({
        runId: RUN,
        telegramId: BigInt(ID(n)),
        destinationId: 'digest',
        botId: BOT,
        messages: [],
        state: 'delivered',
        createdAt: now,
        updatedAt: now
      }))
    })
    expect(await controller.delete(ID(1))).toEqual({ deleted: true })
    expect((await database.readerDelivery.findMany()).map((row) => row.telegramId)).toEqual([BigInt(ID(2))])
    // A sending that saves what it sent to the deleted person ends nothing, and brings no row back
    await new PrismaReaderDeliveryRepository(database).save(
      {
        runId: RUN,
        destinationId: 'digest',
        botId: BOT,
        chat: 'digest',
        reader: ID(1),
        messages: [],
        state: 'delivered'
      },
      now
    )
    expect((await database.readerDelivery.findMany()).map((row) => row.telegramId)).toEqual([BigInt(ID(2))])
    await database.readerDelivery.deleteMany()
    expect(await code(controller.delete(ID(1)))).toBe(NotFoundException)
    expect(await code(controller.delete('nope'))).toBe(NotFoundException)
  })

  it('answers no such reader where the reader is gone by the time the answer is read', async () => {
    const vanishing = new ReadersAdminController(
      { remove: () => Promise.resolve('done'), one: () => Promise.resolve(null) } as never,
      {} as never
    )
    expect(await refused(vanishing.remove(ID(1), READ))).toBeInstanceOf(NotFoundException)
  })

  it('keeps and reads the clean-up settings', async () => {
    expect(await controller.settings()).toEqual({ cleanup: { enabled: false, days: 30 } })
    expect(await controller.saveSettings({ enabled: true, days: 7 })).toEqual({ cleanup: { enabled: true, days: 7 } })
    expect((await controller.settings()).cleanup).toEqual({ enabled: true, days: 7 })
    await controller.saveSettings({ enabled: false, days: 30 })
  })

  it('writes each change to the log by Telegram id, a link by its id, and never a nickname, a name or a code', () => {
    const call = (more: Partial<AuditedCall>): AuditedCall => ({ params: {}, body: {}, answer: {}, note: {}, ...more })
    const target = (handler: object, more: Partial<AuditedCall> = {}): unknown => {
      const audit = auditedOf(handler)
      expect(audit).toBeDefined()
      return audit?.of(call(more))
    }
    const handler = (name: string): object => Reflect.get(ReadersAdminController.prototype, name) as object
    const params = { telegramId: ID(1), botId: BOT, linkId: 'link' }
    expect(auditedOf(handler('addBot'))?.action).toBe(AUDIT_ACTION.ReaderBotAdd)
    expect(target(handler('addBot'), { params })).toEqual({ type: 'reader', id: ID(1), change: { botId: BOT } })
    expect(target(handler('takeBot'), { params })).toEqual({ type: 'reader', id: ID(1), change: { botId: BOT } })
    expect(target(handler('remove'), { params })).toEqual({ type: 'reader', id: ID(1) })
    expect(target(handler('addBack'), { params, answer: { state: 'stopped' } })).toEqual({
      type: 'reader',
      id: ID(1),
      change: { state: 'stopped' }
    })
    expect(target(handler('changeLanguage'), { params, body: { language: 'de' } })).toEqual({
      type: 'reader',
      id: ID(1),
      change: { language: 'de' }
    })
    expect(target(handler('delete'), { params })).toEqual({ type: 'reader', id: ID(1) })
    expect(target(handler('makeLink'), { answer: { id: 'link', botId: BOT, language: 'uk', madeBy: 'Ada' } })).toEqual({
      type: 'reader_link',
      id: 'link',
      change: { botId: BOT, language: 'uk' }
    })
    expect(target(handler('cancelLink'), { params })).toEqual({ type: 'reader_link', id: 'link' })
    expect(target(handler('saveSettings'), { answer: { cleanup: { enabled: true, days: 9 } } })).toEqual({
      type: 'readers',
      id: null,
      change: { enabled: true, days: 9 }
    })
    expect(target(handler('delete'), {})).toEqual({ type: 'reader', id: null })
    expect(target(handler('cancelLink'), {})).toEqual({ type: 'reader_link', id: null })
  })
})
