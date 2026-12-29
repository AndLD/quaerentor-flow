import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { PERMISSION } from '@quaerentor/contracts'
import { Prisma } from '../../src/generated/prisma/client.js'
import { SUPER_ADMIN_ROLE_ID } from '../../src/access/index.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { SymmetricSecretCipher } from '../../src/secrets/index.js'
import { AnswerUpdates } from '../../src/service-bot/application/answer-updates.js'
import { DescribeBot } from '../../src/service-bot/application/describe-bot.js'
import { PollUpdates } from '../../src/service-bot/application/poll-updates.js'
import { TelegramChats } from '../../src/service-bot/application/telegram-chats.js'
import { HttpBotApi } from '../../src/service-bot/infrastructure/http-bot-api.js'
import { PrismaChatRepository } from '../../src/service-bot/infrastructure/prisma-chat-repository.js'
import {
  createReaderAdmin,
  createReaderRule,
  descriptionText,
  readersAllowedOf,
  PrismaReaderRepository,
  READER_LANGUAGES,
  READER_STATE,
  READER_VERDICT,
  ReaderChat,
  ReaderLinks,
  type ReaderLanguage,
  Readers,
  type ShownLink,
  readerLanguageOf
} from '../../src/readers/index.js'
import { createTestDatabase } from './support/test-database.js'

const ADMIN = '00000000-0000-4000-8000-0000000000a1'
const OWNER = '00000000-0000-4000-8000-0000000000a2'
const ANN = '00000000-0000-4000-8000-00000000000a'
const BOT = '00000000-0000-4000-8000-0000000000b1'
const OTHER_BOT = '00000000-0000-4000-8000-0000000000b2'
const TOKEN = '123456:service-bot-secret'
const SITE = 'https://site.example'
const CONTACT = 'help@flow.example'
const log = { debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined }

/** A stub of Telegram for the service's bot: it gives the updates put in it, and keeps what was sent and each description. */
class Telegram {
  readonly sent: { chat: number; text: string }[] = []
  readonly described: { language?: string; text: string }[] = []
  private updates: object[] = []
  private nextId = 1
  private server: Server = createServer((request, response) => {
    let body = ''
    request.on('data', (chunk: Buffer) => (body += chunk.toString()))
    request.on('end', () => {
      const parsed = JSON.parse(body) as {
        offset?: number
        chat_id?: string
        text?: string
        description?: string
        language_code?: string
      }
      const answer = (result: unknown): void => {
        response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ok: true, result }))
      }
      if (request.url === `/bot${TOKEN}/getUpdates`) {
        this.updates = this.updates.filter(
          (update) => (update as { update_id: number }).update_id >= (parsed.offset ?? 0)
        )
        answer(this.updates)
        return
      }
      if (request.url === `/bot${TOKEN}/setMyDescription`) {
        this.described.push({
          text: parsed.description ?? '',
          ...(parsed.language_code && { language: parsed.language_code })
        })
        answer(true)
        return
      }
      this.sent.push({ chat: Number(parsed.chat_id), text: parsed.text ?? '' })
      answer({ message_id: this.sent.length })
    })
  })

  start(): Promise<string> {
    return new Promise((resolve) => {
      this.server.listen(0, '127.0.0.1', () => {
        resolve(`http://127.0.0.1:${String((this.server.address() as AddressInfo).port)}`)
      })
    })
  }

  stop(): Promise<void> {
    return new Promise((resolve) => {
      this.server.close(() => {
        resolve()
      })
    })
  }

  says(chat: number, text: string, more: { username?: string; language?: string; first?: string } = {}): void {
    this.updates.push({
      update_id: this.nextId++,
      message: {
        chat: { id: chat, type: 'private' },
        from: {
          first_name: more.first ?? 'Pat',
          ...(more.username && { username: more.username }),
          language_code: more.language
        },
        text
      }
    })
  }

  blocks(chat: number): void {
    this.updates.push({
      update_id: this.nextId++,
      my_chat_member: { chat: { id: chat, type: 'private' }, new_chat_member: { status: 'kicked' } }
    })
  }
}

describe('the readers of a bot', () => {
  const telegram = new Telegram()
  let database: Database
  let drop: () => Promise<void>
  let chats: TelegramChats
  let links: ReaderLinks
  let readers: Readers
  let polling: PollUpdates
  const now = new Date('2026-12-29T10:00:00Z')
  let ids = 0
  let url: string
  const clock = { now: (): Date => now }
  const newId = (): string => `00000000-0000-4000-8000-${String(100 + ids++).padStart(12, '0')}`

  beforeAll(async () => {
    const test = await createTestDatabase('readers')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    url = await telegram.start()
    const api = new HttpBotApi(url, TOKEN)
    const repository = new PrismaChatRepository(database, clock)
    const store = new PrismaReaderRepository(database)
    chats = new TelegramChats(repository, 'flow_test_bot', clock)
    links = new ReaderLinks(
      store,
      new SymmetricSecretCipher(Buffer.alloc(32, 7).toString('base64url')),
      'flow_test_bot',
      'https://flow.example',
      clock,
      newId
    )
    readers = new Readers(store)
    const chat = new ReaderChat(store, { contact: CONTACT, siteUrl: SITE }, clock, log)
    const answers = new AnswerUpdates(repository, api, clock, SITE, log, null, chat)
    const description = new DescribeBot(api, READER_LANGUAGES, (language) =>
      descriptionText(readerLanguageOf(language), SITE)
    )
    polling = new PollUpdates(
      api,
      answers,
      log,
      () => Promise.resolve(),
      () => description.run()
    )
    for (const [id, language] of [
      [ADMIN, 'uk'],
      [OWNER, 'en'],
      [ANN, 'de']
    ] as const) {
      await database.user.create({ data: { id, language, timeZone: 'Europe/Kyiv', createdAt: now } })
    }
    for (const [id, name] of [
      [BOT, 'News of the day'],
      [OTHER_BOT, 'Sport']
    ] as const) {
      await database.bot.create({
        data: { id, userId: OWNER, name, state: 'active', version: 1, createdAt: now, updatedAt: now }
      })
    }
  })

  afterAll(async () => {
    await telegram.stop()
    await database.$disconnect()
    await drop()
  })

  const read = (): Promise<void> => polling.once(new AbortController().signal)
  const last = (): string => telegram.sent.at(-1)?.text ?? ''
  const made = async (input: { botId?: string; language?: ReaderLanguage } = {}): Promise<ShownLink> => {
    const result = await links.make({
      language: input.language ?? 'uk',
      by: input.botId === undefined ? ADMIN : OWNER,
      ...(input.botId && { botId: input.botId })
    })
    if (!result.ok) throw new Error(result.error)
    return result.value
  }
  const codeOfLink = (link: { url: string } | null): string => new URL(link?.url ?? '').searchParams.get('start') ?? ''
  const stateOf = async (telegramId: number): Promise<string | undefined> =>
    (await database.telegramReader.findUnique({ where: { telegramId: BigInt(telegramId) } }))?.state
  const botsOf = async (telegramId: number): Promise<string[]> =>
    (await database.readerBot.findMany({ where: { telegramId: BigInt(telegramId) } })).map((row) => row.botId).sort()

  it("makes a person a reader of the link's bot by Start, in the link's language, with the policy in the first message", async () => {
    const link = await made({ botId: BOT, language: 'uk' })
    expect(link.code).toHaveLength(43)
    expect(link.telegramUrl).toBe(`https://t.me/flow_test_bot?start=${link.code}`)

    telegram.says(1001, `/start ${link.code}`, { username: 'pat', language: 'en' })
    await read()

    expect(last()).toContain('Дописи надходитимуть сюди.')
    expect(last()).toContain(`${SITE}/uk/privacy`)
    expect(last()).not.toContain('/stop')
    expect(await database.telegramReader.findUnique({ where: { telegramId: 1001n } })).toMatchObject({
      nickname: 'pat',
      name: 'Pat',
      language: 'uk',
      phoneLanguage: 'en',
      state: 'active',
      linkId: link.id
    })
    expect(await readers.ofBot(BOT)).toEqual([{ telegramId: '1001', language: 'uk' }])
    expect(await database.telegramChat.count({ where: { chatId: 1001n } })).toBe(0)
    expect((await links.list()).find((item) => item.id === link.id)?.came).toBe(1)
  })

  it('keeps no code in the store but its digest and its seal, and shows it again to copy', async () => {
    const link = await made({ botId: OTHER_BOT })
    const stored = JSON.stringify(await database.readerLink.findMany())
    expect(stored).not.toContain(link.code)
    expect(await links.show(link.id)).toMatchObject({
      code: link.code,
      telegramUrl: link.telegramUrl,
      botName: 'Sport'
    })
    // A seal moved to another link does not open
    const other = await made()
    const sealed = await database.readerLink.findUniqueOrThrow({ where: { id: link.id }, select: { sealedCode: true } })
    await database.readerLink.update({ where: { id: other.id }, data: { sealedCode: sealed.sealedCode } })
    expect(await links.show(other.id)).toBeNull()
  })

  it('adds the bot of a second link, and answers a link that is cancelled or never was alike', async () => {
    const second = await made({ botId: OTHER_BOT })
    telegram.says(1001, `/start ${second.code}`)
    await read()
    expect(last()).toContain('Дописи надходитимуть сюди.')
    expect(await botsOf(1001)).toEqual([BOT, OTHER_BOT].sort())
    expect((await database.telegramReader.findUniqueOrThrow({ where: { telegramId: 1001n } })).language).toBe('uk')

    const cancelled = await made({ botId: BOT })
    expect(await links.cancel(cancelled.id)).toBe(true)
    expect(await links.cancel(cancelled.id)).toBe(false)
    telegram.says(1002, `/start ${cancelled.code}`, { language: 'fr' })
    await read()
    const forCancelled = last()
    telegram.says(1002, `/start ${'x'.repeat(43)}`, { language: 'fr' })
    await read()
    expect(last()).toBe(forCancelled)
    expect(forCancelled).toContain('ne fonctionne plus')
    expect(await stateOf(1002)).toBeUndefined()
    expect(await links.show(cancelled.id)).toBeNull()
    expect(await links.read(cancelled.code)).toBeNull()
    // Those who came by it stay
    expect(await readers.ofBot(BOT)).toEqual([{ telegramId: '1001', language: 'uk' }])
  })

  it("reads a link by its code for the public page: the language, the bot and Telegram's address, and nothing more", async () => {
    const link = await made({ botId: BOT, language: 'pl' })
    expect(await links.read(link.code)).toEqual({
      language: 'pl',
      botName: 'News of the day',
      telegramUrl: link.telegramUrl
    })
    const service = await made({ language: 'en' })
    expect(await links.read(service.code)).toEqual({ language: 'en', telegramUrl: service.telegramUrl })
    expect(await links.read('short')).toBeNull()
    expect(await links.read('y'.repeat(43))).toBeNull()
    // A link of a bot its user deleted lets no one in and reads as unknown
    const gone = await database.bot.create({
      data: {
        id: newId(),
        userId: OWNER,
        name: 'Gone',
        state: 'active',
        version: 1,
        createdAt: now,
        updatedAt: now,
        deletedAt: now
      }
    })
    expect((await links.make({ language: 'uk', by: OWNER, botId: gone.id })).ok).toBe(false)
    // Another admin makes no link for a bot that is not theirs
    expect((await links.make({ language: 'uk', by: ADMIN, botId: BOT })).ok).toBe(false)
  })

  it('makes one reader of two presses at once', async () => {
    const link = await made({ botId: BOT })
    const store = new PrismaReaderRepository(database)
    const person = { telegramId: '2001', name: 'Twin' }
    const [first, second] = await Promise.all([
      store.admit({ person, linkId: link.id, botId: BOT, language: 'uk', now }),
      store.admit({ person, linkId: link.id, botId: BOT, language: 'uk', now })
    ])
    expect([first.outcome, second.outcome].sort()).toEqual(['again', 'came'])
    expect(await database.telegramReader.count({ where: { telegramId: 2001n } })).toBe(1)
    expect(await botsOf(2001)).toEqual([BOT])
  })

  it('stops a reader by /stop and by a block, answers in no word of a command, and brings them back by a link', async () => {
    const link = await made({ botId: BOT })
    telegram.says(1003, `/start ${link.code}`, { language: 'uk' })
    await read()
    telegram.says(1003, '/stop')
    await read()
    expect(last()).toContain('Сюди більше нічого не надходитиме.')
    expect(await stateOf(1003)).toBe('stopped')
    expect((await readers.ofBot(BOT)).map((reader) => reader.telegramId)).not.toContain('1003')

    // A message of a stopped reader is answered with the contact, and a plain Start does not bring them back
    telegram.says(1003, '/start')
    await read()
    expect(last()).toContain(CONTACT)
    expect(await stateOf(1003)).toBe('stopped')

    telegram.says(1003, `/start ${link.code}`)
    await read()
    expect(await stateOf(1003)).toBe('active')
    expect((await readers.ofBot(BOT)).map((reader) => reader.telegramId)).toContain('1003')

    telegram.blocks(1003)
    await read()
    expect(await stateOf(1003)).toBe('stopped')
    // Nobody is told of a block: the bot cannot write
    const told = telegram.sent.length
    telegram.blocks(1003)
    await read()
    expect(telegram.sent.length).toBe(told)
  })

  it('keeps a removed person out, whatever the link, and marks that they want to return', async () => {
    const link = await made({ botId: BOT })
    telegram.says(1004, `/start ${link.code}`, { language: 'en' })
    await read()
    await database.telegramReader.update({ where: { telegramId: 1004n }, data: { state: 'removed' } })

    telegram.says(1004, `/start ${link.code}`, { language: 'en', username: 'again' })
    await read()
    expect(last()).toBe(`Дописи сюди більше не надходять. Щоб їх знову отримувати, напишіть на ${CONTACT}`)
    expect(await database.telegramReader.findUnique({ where: { telegramId: 1004n } })).toMatchObject({
      state: 'removed',
      wantsBack: true,
      nickname: 'again'
    })
    expect((await readers.ofBot(BOT)).map((reader) => reader.telegramId)).not.toContain('1004')
    // A block and /stop leave a removed person removed
    telegram.says(1004, '/stop')
    await read()
    expect(await stateOf(1004)).toBe('removed')
    // And a fresh Start, with a link that works, does not let them in either
    const fresh = await made({ botId: OTHER_BOT })
    telegram.says(1004, `/start ${fresh.code}`, { language: 'en' })
    await read()
    expect(await botsOf(1004)).toEqual([BOT])
  })

  it("finds a person by Telegram's id and never by a nickname that passed to someone else", async () => {
    const link = await made({ botId: BOT })
    telegram.says(1005, `/start ${link.code}`, { username: 'shared_name' })
    await read()
    // The nickname passes to another person, who joins no one; the first writes under a new one
    telegram.says(3001, 'hello', { username: 'shared_name' })
    await read()
    expect(telegram.sent.at(-1)?.chat).toBe(3001)
    expect(last()).toContain('I only send your posts here')
    expect(await database.telegramReader.count({ where: { telegramId: 3001n } })).toBe(0)
    telegram.says(1005, 'hello', { username: 'new_name' })
    await read()
    expect(await database.telegramReader.findUnique({ where: { telegramId: 1005n } })).toMatchObject({
      nickname: 'new_name',
      state: 'active'
    })
    expect(await botsOf(1005)).toEqual([BOT])
    expect((await readers.ofBot(BOT)).map((reader) => reader.telegramId)).toContain('1005')
  })

  it('meets a chat joined to an account by the same id, in either order, and keeps one truth between the two', async () => {
    // A reader first, then the account joins the same chat
    const link = await made({ botId: BOT, language: 'uk' })
    telegram.says(1006, `/start ${link.code}`)
    await read()
    const code = codeOfLink(await chats.link(ANN, false))
    telegram.says(1006, `/start ${code}`, { language: 'de' })
    await read()
    expect(await chats.of(ANN)).toMatchObject({ chat: { name: 'Pat' } })
    expect(await stateOf(1006)).toBe('active')
    expect(await botsOf(1006)).toEqual([BOT])
    // The account's language wins
    expect((await readers.ofBot(BOT)).find((reader) => reader.telegramId === '1006')?.language).toBe('de')

    // The chat is left in the cabinet: the reader stops with it
    expect(await chats.leave(ANN)).toBe(true)
    expect(await stateOf(1006)).toBe('stopped')
    expect(await botsOf(1006)).toEqual([BOT])
    telegram.says(1006, `/start ${link.code}`)
    await read()
    expect(await stateOf(1006)).toBe('active')
    expect((await readers.ofBot(BOT)).find((reader) => reader.telegramId === '1006')?.language).toBe('uk')

    // An account first, then the invitation: the reader is the account's person, in the account's language
    const account = codeOfLink(await chats.link(ANN, false))
    telegram.says(1007, `/start ${account}`, { language: 'uk' })
    await read()
    telegram.says(1007, `/start ${link.code}`, { language: 'uk' })
    await read()
    expect(last()).toContain('Fertig.')
    expect(await chats.of(ANN)).toMatchObject({ chat: { name: 'Pat' } })
    expect(await botsOf(1007)).toEqual([BOT])
    // /stop leaves the chat as before and stops the reader, with the account's own words
    telegram.says(1007, '/stop')
    await read()
    expect(await chats.of(ANN)).not.toHaveProperty('chat')
    expect(await stateOf(1007)).toBe('stopped')
    expect(last()).toContain('This chat is left')
  })

  it('moves a chat to another account without a change to its reader', async () => {
    const other = '00000000-0000-4000-8000-0000000000a3'
    await database.user.create({ data: { id: other, language: 'en', timeZone: 'Europe/Kyiv', createdAt: now } })
    const link = await made({ botId: BOT })
    telegram.says(1008, `/start ${link.code}`)
    await read()
    telegram.says(1008, `/start ${codeOfLink(await chats.link(ANN, false))}`)
    await read()
    const move = codeOfLink(await chats.link(other, false))
    telegram.says(1008, `/start ${move}`)
    await read()
    telegram.says(1008, `/start ${codeOfLink(await chats.link(other, true))}`)
    await read()
    expect(await chats.of(other)).toMatchObject({ chat: { name: 'Pat' } })
    expect(await stateOf(1008)).toBe('active')
    expect(await botsOf(1008)).toEqual([BOT])
  })

  it('answers a reader who writes anything, with the contact in their language, and one who is no reader as before', async () => {
    const link = await made({ botId: BOT, language: 'ru' })
    telegram.says(1009, `/start ${link.code}`)
    await read()
    telegram.says(1009, 'I need help')
    await read()
    expect(last()).toBe(`Чтобы что-то изменить, напишите на ${CONTACT}`)
    telegram.says(4001, 'I need help')
    await read()
    expect(last()).toContain('I only send your posts here')
  })

  it('sets the description of the bot in every language, and for every other, once before it listens', async () => {
    telegram.described.length = 0
    const api = new HttpBotApi(url, TOKEN)
    const description = new DescribeBot(api, READER_LANGUAGES, (language) =>
      descriptionText(readerLanguageOf(language), SITE)
    )
    await new PollUpdates(
      api,
      { handle: () => Promise.resolve() },
      log,
      () => Promise.resolve(),
      () => description.run()
    ).run(AbortSignal.abort())
    // The description is set beside the listening, not before it
    for (let waited = 0; telegram.described.length <= READER_LANGUAGES.length && waited < 100; waited += 1) {
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
    expect(telegram.described.map((entry) => entry.language)).toEqual([...READER_LANGUAGES, undefined])
    expect(telegram.described.every((entry) => entry.text.length <= 512 && entry.text.includes('/privacy'))).toBe(true)
  })

  it('asks who may have readers: an owner who holds the permission, whatever keys the owner is on', async () => {
    const rule = createReaderRule(database, clock)
    expect(await rule.verdictOf(OWNER)).toBe(READER_VERDICT.NoPermission)
    expect(await rule.allows(OWNER)).toBe(false)
    expect(await readersAllowedOf(database, clock)(OWNER)).toBe(false)
    await database.userRole.create({ data: { userId: OWNER, roleId: SUPER_ADMIN_ROLE_ID, grantedAt: now } })
    expect(await rule.verdictOf(OWNER)).toBe(READER_VERDICT.Allowed)
    expect(await readersAllowedOf(database, clock)(OWNER)).toBe(true)
    // An admin put the owner on the service's keys: the readers are no concern of that (the owner, 2026-12-29)
    await database.serviceKeyUser.create({ data: { userId: OWNER, enabledAt: now } })
    expect(await rule.verdictOf(OWNER)).toBe(READER_VERDICT.Allowed)
    await database.serviceKeyUser.delete({ where: { userId: OWNER } })
    await database.userRole.delete({ where: { userId_roleId: { userId: OWNER, roleId: SUPER_ADMIN_ROLE_ID } } })
    expect(await rule.allows(OWNER)).toBe(false)
  })

  it('gives the two permissions to the super-admin role, which the migration makes', async () => {
    const role = await database.role.findUniqueOrThrow({ where: { id: SUPER_ADMIN_ROLE_ID } })
    expect(role.permissions).toEqual(expect.arrayContaining([PERMISSION.ReadersView, PERMISSION.ReadersManage]))
  })

  it("keeps a reader as it is when its link goes, and takes the bot's readers with the bot", async () => {
    const link = await made({ botId: OTHER_BOT })
    telegram.says(1010, `/start ${link.code}`)
    await read()
    await database.readerLink.delete({ where: { id: link.id } })
    expect(await stateOf(1010)).toBe('active')
    expect((await database.telegramReader.findUniqueOrThrow({ where: { telegramId: 1010n } })).linkId).toBeNull()
    expect(READER_STATE.Active).toBe('active')
  })

  it('keeps the stop of a removed person: "Add back" makes them stopped, and a link and Start makes them active again', async () => {
    const admin = createReaderAdmin(database, clock)
    const link = await made({ botId: BOT })
    telegram.says(2001, `/start ${link.code}`, { language: 'en' })
    await read()
    expect(await admin.remove('2001')).toBe('done')
    expect(await admin.one('2001', false)).toMatchObject({ state: 'removed', stoppedWhileRemoved: false })

    // They stop by themselves while they are removed: nothing changes but that the stop is kept
    telegram.says(2001, '/stop')
    await read()
    expect(await admin.one('2001', false)).toMatchObject({ state: 'removed', stoppedWhileRemoved: true })
    // A bare Start with no link does not undo it: only a person who comes by a link has come back
    telegram.says(2001, '/start')
    await read()
    expect(await admin.one('2001', false)).toMatchObject({
      state: 'removed',
      stoppedWhileRemoved: true,
      wantsBack: true
    })
    telegram.says(2001, '/stop')
    await read()
    // A stop is no wish to return
    expect(await admin.one('2001', false)).toMatchObject({ stoppedWhileRemoved: true, wantsBack: false })
    expect(await admin.addBack('2001')).toBe('done')
    expect(await admin.one('2001', false)).toMatchObject({
      state: 'stopped',
      wantsBack: false,
      stoppedWhileRemoved: false
    })
    expect((await readers.ofBot(BOT)).map((reader) => reader.telegramId)).not.toContain('2001')
    expect(await admin.addBack('2001')).toBe('not-removed')
    telegram.says(2001, `/start ${link.code}`, { language: 'en' })
    await read()
    expect(await stateOf(2001)).toBe('active')

    // Removed again and then Start by a link: they came back by themselves, so the stop no longer holds and "Add back" makes them active
    await admin.remove('2001')
    telegram.says(2001, '/stop')
    await read()
    telegram.says(2001, `/start ${link.code}`, { language: 'en' })
    await read()
    expect(await admin.one('2001', false)).toMatchObject({
      state: 'removed',
      wantsBack: true,
      stoppedWhileRemoved: false
    })
    await admin.addBack('2001')
    expect(await stateOf(2001)).toBe('active')
    expect((await readers.ofBot(BOT)).map((reader) => reader.telegramId)).toContain('2001')
  })

  it('marks a removed reader whose chat is joined to an account when they press Start, and reads their labels again whenever they write', async () => {
    const admin = createReaderAdmin(database, clock)
    const link = await made({ botId: BOT })
    telegram.says(2002, `/start ${link.code}`, { username: 'first' })
    await read()
    const code = codeOfLink(await chats.link(ANN, true))
    telegram.says(2002, `/start ${code}`)
    await read()
    expect(await chats.of(ANN)).toMatchObject({ chat: { name: 'Pat' } })
    await admin.remove('2002')

    // The account's side answers; the reader's side only notes who they are now and that they want to return
    telegram.says(2002, 'hello', { username: 'second', first: 'Pat Two' })
    await read()
    expect(await database.telegramReader.findUnique({ where: { telegramId: 2002n } })).toMatchObject({
      nickname: 'second',
      name: 'Pat Two',
      wantsBack: false
    })
    telegram.says(2002, '/start', { username: 'third' })
    await read()
    expect(await database.telegramReader.findUnique({ where: { telegramId: 2002n } })).toMatchObject({
      nickname: 'third',
      state: 'removed',
      wantsBack: true
    })
    await chats.leave(ANN)
    await admin.delete('2002')
  })

  it('cleans up the stopped and the removed by days, only once an admin turns it on, and leaves the active and the account alone', async () => {
    const admin = createReaderAdmin(database, clock)
    const day = 24 * 60 * 60 * 1000
    const ago = (days: number): Date => new Date(now.getTime() - days * day)
    const rows = [
      [3001n, 'stopped', 40],
      [3002n, 'removed', 40],
      [3003n, 'stopped', 10],
      [3004n, 'active', 400],
      [3005n, 'removed', 31]
    ] as const
    for (const [telegramId, state, days] of rows) {
      await database.telegramReader.create({
        data: { telegramId, name: 'Old', language: 'uk', state, stateAt: ago(days), joinedAt: ago(500) }
      })
      await database.readerBot.create({ data: { telegramId, botId: BOT, addedAt: ago(500) } })
    }
    // A stopped reader whose chat is joined to an account: their record goes, and the account's chat stays
    await database.telegramChat.create({ data: { userId: OWNER, chatId: 3005n, name: 'Account', joinedAt: ago(500) } })
    // What was sent to a reader goes with their record (task 27.6), and stays for one whose record stays
    const RUN = '00000000-0000-4000-8000-0000000000c1'
    await database.readerDelivery.createMany({
      data: [3001n, 3002n, 3003n, 3004n].map((telegramId) => ({
        runId: RUN,
        telegramId,
        destinationId: 'digest',
        botId: BOT,
        messages: [],
        state: 'delivered',
        createdAt: ago(40),
        updatedAt: ago(40)
      }))
    })

    // Off by default, and a pass that is off deletes nothing
    expect(await admin.cleanup()).toEqual({ enabled: false, days: 30 })
    expect(await admin.prune()).toBe(0)
    expect(await database.telegramReader.count({ where: { telegramId: { gte: 3001n, lte: 3005n } } })).toBe(5)

    await admin.saveCleanup({ enabled: true, days: 30 })
    expect(await admin.cleanup()).toEqual({ enabled: true, days: 30 })
    expect(await admin.prune()).toBe(3)
    const left = await database.telegramReader.findMany({
      where: { telegramId: { gte: 3001n, lte: 3005n } },
      orderBy: { telegramId: 'asc' }
    })
    expect(left.map((reader) => reader.telegramId)).toEqual([3003n, 3004n])
    expect(await database.readerBot.count({ where: { telegramId: { in: [3001n, 3002n, 3005n] } } })).toBe(0)
    expect(await database.telegramChat.count({ where: { chatId: 3005n } })).toBe(1)
    expect(
      (await database.readerDelivery.findMany({ orderBy: { telegramId: 'asc' } })).map((row) => row.telegramId)
    ).toEqual([3003n, 3004n])

    // Fewer days reach more records
    await admin.saveCleanup({ enabled: true, days: 5 })
    expect(await admin.prune()).toBe(1)
    await admin.saveCleanup({ enabled: false, days: 30 })
    await database.telegramChat.deleteMany({ where: { chatId: 3005n } })
    await database.telegramReader.deleteMany({ where: { telegramId: { in: [3004n] } } })
    await database.readerDelivery.deleteMany()
  })

  it('lets a person in by a link of the service, which has no bot to add', async () => {
    const link = await made()
    telegram.says(2101, `/start ${link.code}`, { language: 'en' })
    await read()
    expect(await stateOf(2101)).toBe('active')
    expect(await botsOf(2101)).toEqual([])
  })

  it('reads a language the service does not know as English, and passes on a failure that is no erased bot', async () => {
    await database.telegramReader.create({
      data: { telegramId: 6001n, name: 'Old', language: 'xx', state: 'active', stateAt: now, joinedAt: now }
    })
    await database.readerBot.create({ data: { telegramId: 6001n, botId: BOT, addedAt: now } })
    expect((await readers.ofBot(BOT)).find((reader) => reader.telegramId === '6001')?.language).toBe('en')

    const failing = (code: string): PrismaReaderRepository =>
      new PrismaReaderRepository({
        bot: { count: () => Promise.resolve(1) },
        readerLink: {
          create: () => Promise.reject(new Prisma.PrismaClientKnownRequestError('failed', { code, clientVersion: '7' }))
        }
      } as unknown as Database)
    const link = {
      id: newId(),
      digest: 'd',
      sealedCode: 's',
      language: 'uk' as const,
      createdBy: OWNER,
      createdAt: now
    }
    expect(await failing('P2003').addLink({ ...link, botId: BOT })).toBe(false)
    await expect(failing('P2002').addLink({ ...link, botId: BOT })).rejects.toThrow('failed')
  })
})
