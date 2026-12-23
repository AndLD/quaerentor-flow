import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { PrismaDataExportReader } from '../../src/account-data/infrastructure/prisma-data-export-reader.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { AnswerUpdates } from '../../src/service-bot/application/answer-updates.js'
import { PollUpdates } from '../../src/service-bot/application/poll-updates.js'
import { TelegramChats } from '../../src/service-bot/application/telegram-chats.js'
import { HttpBotApi } from '../../src/service-bot/infrastructure/http-bot-api.js'
import { PrismaChatRepository } from '../../src/service-bot/infrastructure/prisma-chat-repository.js'
import { createTestDatabase } from './support/test-database.js'

const ANN = '00000000-0000-4000-8000-00000000000a'
const BOB = '00000000-0000-4000-8000-00000000000b'
const TOKEN = '123456:service-bot-secret'
const SITE = 'https://site.example'
const log = { debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined }

/** A stub of Telegram for the service's bot: it gives the updates put in it and keeps what was sent. */
class Telegram {
  readonly sent: { chat: number; text: string }[] = []
  private updates: object[] = []
  private nextId = 1
  private server: Server = createServer((request, response) => {
    let body = ''
    request.on('data', (chunk: Buffer) => (body += chunk.toString()))
    request.on('end', () => {
      const { offset, chat_id: chat, text } = JSON.parse(body) as { offset?: number; chat_id?: string; text?: string }
      const answer = (result: unknown): void => {
        response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ok: true, result }))
      }
      if (request.url === `/bot${TOKEN}/getUpdates`) {
        this.updates = this.updates.filter((update) => (update as { update_id: number }).update_id >= (offset ?? 0))
        answer(this.updates)
        return
      }
      this.sent.push({ chat: Number(chat), text: text ?? '' })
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

  says(chat: number, text: string, more: { username?: string; language?: string } = {}): void {
    this.updates.push({
      update_id: this.nextId++,
      message: {
        chat: { id: chat, type: 'private' },
        from: { first_name: 'Ann', ...(more.username && { username: more.username }), language_code: more.language },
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

describe("joining a chat to the service's Telegram bot", () => {
  const telegram = new Telegram()
  let database: Database
  let drop: () => Promise<void>
  let chats: TelegramChats
  let polling: PollUpdates
  let now = new Date('2026-12-21T10:00:00Z')
  let url: string
  const clock = { now: (): Date => now }

  beforeAll(async () => {
    const test = await createTestDatabase('service_bot')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    url = await telegram.start()
    const api = new HttpBotApi(url, TOKEN)
    const repository = new PrismaChatRepository(database)
    chats = new TelegramChats(repository, 'flow_test_bot', clock)
    const answers = new AnswerUpdates(repository, api, clock, SITE, log)
    polling = new PollUpdates(api, answers, log, () => Promise.resolve())
    for (const id of [ANN, BOB]) {
      await database.user.create({ data: { id, language: 'uk', timeZone: 'Europe/Kyiv', createdAt: now } })
    }
  })

  afterAll(async () => {
    await telegram.stop()
    await database.$disconnect()
    await drop()
  })

  const read = (): Promise<void> => polling.once(new AbortController().signal)
  const codeOf = async (user: string, move = false): Promise<string> => {
    const link = await chats.link(user, move)
    return new URL(link?.url ?? '').searchParams.get('start') ?? ''
  }
  const last = (): string => telegram.sent.at(-1)?.text ?? ''

  it('joins the chat by Start with the code, once, and says so in the language of the chat', async () => {
    const code = await codeOf(ANN)
    expect(await chats.of(ANN)).toMatchObject({ available: true, link: { state: 'waiting' } })
    expect(JSON.stringify(await database.telegramLinkCode.findMany())).not.toContain(code)

    telegram.says(100, `/start ${code}`, { username: 'ann', language: 'uk' })
    await read()

    expect(await chats.of(ANN)).toEqual({ available: true, chat: { name: '@ann', joinedAt: now.toISOString() } })
    expect(last()).toContain('чат приєднано')
    expect(last()).toContain(SITE)

    telegram.says(100, `/start ${code}`)
    await read()
    expect(last()).toContain('has ended or was used')
    telegram.says(300, `/start ${code}`)
    await read()
    expect(last()).toContain('has ended or was used')
    expect(await database.telegramChat.count()).toBe(1)
  })

  it('takes no code that ended, and offers the page a new one', async () => {
    const code = await codeOf(BOB)
    now = new Date(now.getTime() + 11 * 60_000)

    expect((await chats.of(BOB)).link).toBeUndefined()
    telegram.says(200, `/start ${code}`)
    await read()

    expect(last()).toContain('has ended')
    expect((await chats.of(BOB)).chat).toBeUndefined()
  })

  it('moves no chat by a confirmation given before the bot said it is taken', async () => {
    telegram.says(100, `/start ${await codeOf(BOB, true)}`, { username: 'ann' })
    await read()

    expect(last()).toContain('joined to another account')
    expect((await chats.of(ANN)).chat).toBeDefined()
    expect((await chats.of(BOB)).chat).toBeUndefined()
  })

  it('moves a chat of another account only when the user confirms it by a new code', async () => {
    telegram.says(100, `/start ${await codeOf(BOB)}`, { username: 'ann' })
    await read()

    expect(last()).toContain('joined to another account')
    expect(await chats.of(BOB)).toMatchObject({ link: { state: 'taken' } })
    expect((await chats.of(BOB)).chat).toBeUndefined()
    expect((await chats.of(ANN)).chat).toBeDefined()

    // The confirmation moves that chat alone
    const moving = await codeOf(BOB, true)
    telegram.says(100, `/start ${moving}`, { username: 'ann' })
    await read()

    expect(last()).toContain('left the other account')
    expect((await chats.of(BOB)).chat?.name).toBe('@ann')
    expect((await chats.of(ANN)).chat).toBeUndefined()
  })

  it('keeps a newer link when an older one finds its chat taken, and confirms no other chat', async () => {
    await chats.link(ANN, false)
    const repository = new PrismaChatRepository(database)
    const newer = await repository.codeOfUser(ANN)

    await repository.keepTaken({ userId: ANN, digest: 'older', chatId: '100', state: 'taken', expiresAt: now })

    expect(await repository.codeOfUser(ANN)).toEqual(newer)
  })

  it('answers an ended link when the join itself fails', async () => {
    const code = await codeOf(ANN)
    const repository = new PrismaChatRepository(database)
    repository.join = () => Promise.reject(new Error('the account is gone'))
    const answers = new AnswerUpdates(repository, new HttpBotApi(url, TOKEN), clock, SITE, log)

    await answers.handle({ kind: 'start', chatId: '555', code, name: 'Ann', language: 'en' })

    expect(last()).toContain('has ended or was used')
  })

  it('takes the new chat of an account in place of the earlier one', async () => {
    telegram.says(101, `/start ${await codeOf(BOB)}`)
    await read()

    expect((await chats.of(BOB)).chat?.name).toBe('Ann')
    expect((await database.telegramChat.findMany()).map(({ chatId }) => Number(chatId))).toEqual([101])
  })

  it('leaves by /stop, by a block of the bot and from the website', async () => {
    telegram.says(101, '/stop')
    await read()
    expect(last()).toContain('is left')
    expect((await chats.of(BOB)).chat).toBeUndefined()
    telegram.says(101, '/stop@flow_test_bot')
    await read()
    expect(last()).toContain('not joined')

    telegram.says(102, `/start ${await codeOf(BOB)}`)
    telegram.blocks(102)
    await read()
    expect((await chats.of(BOB)).chat).toBeUndefined()

    telegram.says(103, `/start ${await codeOf(BOB)}`)
    await read()
    expect(await chats.leave(BOB)).toBe(true)
    expect(await chats.leave(BOB)).toBe(false)
  })

  it('answers any other message with one line that leads to the website, and no group', async () => {
    const before = telegram.sent.length
    telegram.says(100, 'hello')
    telegram.says(100, '/start')
    await read()

    expect(telegram.sent.length - before).toBe(2)
    expect(last()).toContain('Everything else is on the website')
  })

  it('gives the chat in the export of the data, and erases it with the account', async () => {
    telegram.says(104, `/start ${await codeOf(ANN)}`, { username: 'ann' })
    await read()
    await chats.link(ANN, false)

    const exported = await new PrismaDataExportReader(database).read(ANN, now)
    expect(exported.telegramChat).toEqual({ chatId: '104', name: '@ann', joinedAt: now.toISOString() })

    await database.user.delete({ where: { id: ANN } })
    expect(await database.telegramChat.count()).toBe(0)
    expect(await database.telegramLinkCode.count({ where: { userId: ANN } })).toBe(0)
  })

  it('never names the token in an error', async () => {
    const unreachable = new HttpBotApi('http://127.0.0.1:1', TOKEN)

    await expect(unreachable.send('1', 'hi')).rejects.toThrow(
      /^Telegram could not be reached for sendMessage: TypeError$/
    )
  })
})
