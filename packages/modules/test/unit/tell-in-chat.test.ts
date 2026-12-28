import 'reflect-metadata'
import { chatNoticeQueue } from '@quaerentor/contracts'
import { NOTIFICATION_KIND } from '@quaerentor/kernel'
import { InMemoryJobQueue } from '../../src/queue/index.js'
import type { BotApi } from '../../src/service-bot/application/bot-api.js'
import type { ChatRepository, JoinedChat } from '../../src/service-bot/application/chat-repository.js'
import { type ChatUser, TELL_IN_CHAT, TellInChat } from '../../src/service-bot/application/tell-in-chat.js'
import { ServiceBotRunnerModule } from '../../src/service-bot/index.js'
import { ChatNoticesConsumer } from '../../src/service-bot/interfaces/chat-notices.consumer.js'

const log = { debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined }
const ANN = '00000000-0000-4000-8000-00000000000a'
const BOT = '00000000-0000-4000-8000-0000000000b1'
const RUN = '00000000-0000-4000-8000-0000000000c1'
const UNTIL = '2026-12-23T10:00:00.000Z'
const job = (params: Record<string, string | number> = {}): Parameters<TellInChat['handle']>[0] => ({
  userId: ANN,
  kind: NOTIFICATION_KIND.PostAwaitsReview,
  params: { botId: BOT, runId: RUN, botName: 'Energy', until: UNTIL, ...params }
})

function setUp(options: { chat?: JoinedChat | null; user?: ChatUser | null; wants?: boolean; failure?: Error } = {}): {
  tell: TellInChat
  sent: { chatId: string; text: string }[]
  left: string[]
} {
  const sent: { chatId: string; text: string }[] = []
  const left: string[] = []
  const api: BotApi = {
    updates: () => Promise.resolve([]),
    send: (chatId, text) => {
      if (options.failure !== undefined) return Promise.reject(options.failure)
      sent.push({ chatId, text })
      return Promise.resolve()
    }
  }
  const chat: JoinedChat | null =
    options.chat === undefined ? { userId: ANN, chatId: '77', name: 'Ann', joinedAt: new Date(0) } : options.chat
  const chats: Pick<ChatRepository, 'chatOfUser' | 'leaveOfTelegram'> = {
    chatOfUser: () => Promise.resolve(chat),
    leaveOfTelegram: (chatId) => {
      left.push(chatId)
      return Promise.resolve(true)
    }
  }
  const tell = new TellInChat(
    chats,
    api,
    (ids) => Promise.resolve(options.wants === false ? [] : ids),
    () => Promise.resolve(options.user === undefined ? { language: 'en', timeZone: 'Europe/Kyiv' } : options.user),
    'https://flow.example',
    log
  )
  return { tell, sent, left }
}

describe('the notice of a post that waits, in the private chat', () => {
  it('names the bot, until when the post waits in the time zone of the user, and the way to it, and holds no text of the post', async () => {
    const { tell, sent } = setUp()

    await tell.handle(job())

    expect(sent).toHaveLength(1)
    expect(sent[0]?.chatId).toBe('77')
    expect(sent[0]?.text).toBe(
      `A post of “Energy” waits for your review until 23 Dec 2026, 12:00 GMT+2. Open it to read it, change it, publish it or discard it: https://flow.example/en/app/bots/${BOT}/runs/${RUN}`
    )
  })

  it('names the time zone of the user beside the time, whatever the zone is (I-132)', async () => {
    const { tell, sent } = setUp({ user: { language: 'en', timeZone: 'America/New_York' } })

    await tell.handle(job())

    expect(sent[0]?.text).toContain('until 23 Dec 2026, 05:00 GMT-5.')
  })

  it('speaks the language of the user', async () => {
    const { tell, sent } = setUp({ user: { language: 'uk', timeZone: 'UTC' } })

    await tell.handle(job())

    expect(sent[0]?.text).toContain('чекає на вашу перевірку до')
    expect(sent[0]?.text).toContain(`https://flow.example/uk/app/bots/${BOT}/runs/${RUN}`)
  })

  it('speaks Russian to a user whose account is in Russian, with the time in Russian, and no Ukrainian letters (I-91)', async () => {
    const { tell, sent } = setUp({ user: { language: 'ru', timeZone: 'UTC' } })
    await tell.handle(job())
    const noEnd = setUp({ user: { language: 'ru', timeZone: 'UTC' } })
    await noEnd.tell.handle({
      userId: ANN,
      kind: NOTIFICATION_KIND.PostAwaitsReview,
      params: { botId: BOT, runId: RUN, botName: 'Energy' }
    })
    const still = setUp({ user: { language: 'ru', timeZone: 'UTC' } })
    await still.tell.handle(job({ reminder: 'true' }))

    expect(sent[0]?.text).toContain('ждёт вашей проверки до')
    expect(sent[0]?.text).toContain('23 дек. 2026')
    expect(sent[0]?.text).toContain(`https://flow.example/ru/app/bots/${BOT}/runs/${RUN}`)
    expect(noEnd.sent[0]?.text).toContain('пока вы её не сделаете')
    expect(still.sent[0]?.text).toContain('всё ещё ждёт вашей проверки')
    for (const one of [sent, noEnd.sent, still.sent]) expect(one[0]?.text).not.toMatch(/[іїєґІЇЄҐ]/)
  })

  it('sends nothing to a user who switched it off, who has not joined the chat, or whose account is gone', async () => {
    for (const options of [{ wants: false }, { chat: null }, { user: null }]) {
      const { tell, sent } = setUp(options)
      await tell.handle(job())
      expect(sent).toEqual([])
    }
  })

  it('says that a post with no expiry waits as long as it takes, and a reminder that it still waits, in both languages, with the way to it (task 24.4)', async () => {
    const link = `https://flow.example/en/app/bots/${BOT}/runs/${RUN}`
    const noEnd = setUp()
    await noEnd.tell.handle({
      userId: ANN,
      kind: NOTIFICATION_KIND.PostAwaitsReview,
      params: { botId: BOT, runId: RUN, botName: 'Energy' }
    })
    const reminder = setUp()
    await reminder.tell.handle(job({ until: '', reminder: 'true' }))
    const uk = setUp({ user: { language: 'uk', timeZone: 'Europe/Kyiv' } })
    await uk.tell.handle(job({ reminder: 'true' }))

    expect(noEnd.sent[0]?.text).toContain('waits for your review, as long as it takes')
    expect(noEnd.sent[0]?.text).toContain(link)
    expect(reminder.sent[0]?.text).toContain('still waits for your review')
    expect(reminder.sent[0]?.text).not.toContain('until')
    expect(reminder.sent[0]?.text).toContain(link)
    expect(uk.sent[0]?.text).toContain('усе ще чекає на вашу перевірку')
  })

  it('sends nothing for another kind, or for an event that lacks what it names', async () => {
    const { tell, sent } = setUp()

    await tell.handle({ ...job(), kind: NOTIFICATION_KIND.RunFailed })
    await tell.handle({ userId: ANN, kind: NOTIFICATION_KIND.PostAwaitsReview, params: { botId: BOT } })

    expect(sent).toEqual([])
  })

  it('has the user leave the chat that blocked the bot, and leaves any other failure to the queue', async () => {
    const blocked = setUp({ failure: new Error('Telegram refused sendMessage: 403 Forbidden') })
    await expect(blocked.tell.handle(job())).resolves.toBeUndefined()
    expect(blocked.left).toEqual(['77'])

    const passing = setUp({ failure: new Error('Telegram refused sendMessage: 502') })
    await expect(passing.tell.handle(job())).rejects.toThrow('502')
    expect(passing.left).toEqual([])
  })

  it('is consumed from its queue where the runner has the bot, and by none that has not', async () => {
    const { tell, sent } = setUp()
    const queue = new InMemoryJobQueue()

    await new ChatNoticesConsumer(queue, null).onApplicationBootstrap()
    await new ChatNoticesConsumer(queue, tell).onApplicationBootstrap()
    await queue.send(chatNoticeQueue, job(), { id: 'chat-1' })
    await queue.runPending()

    expect(sent).toHaveLength(1)
  })

  it('is wired where the runner has the service bot token', async () => {
    const providers = Reflect.getMetadata('providers', ServiceBotRunnerModule) as {
      provide: symbol
      useFactory: (...args: unknown[]) => unknown
    }[]
    const factory = providers.find(({ provide }) => provide === TELL_IN_CHAT)?.useFactory
    const settings = {
      apiUrl: 'http://localhost:9',
      token: 't',
      polls: false,
      siteUrl: 'https://flow.example',
      contact: ''
    }
    const clock = { now: (): Date => new Date('2026-12-22T12:00:00Z') }
    const user = { language: 'uk', timeZone: 'UTC' }
    const database = {
      telegramChat: {
        findUnique: () =>
          Promise.resolve({ userId: ANN, chatId: 77n, name: 'Ann', joinedAt: new Date(0), createdAt: new Date(0) }),
        findFirst: () => Promise.resolve(null)
      },
      user: { findUnique: ({ where }: { where: { id: string } }) => Promise.resolve(where.id === ANN ? user : null) },
      notificationChoice: { findMany: () => Promise.resolve([]) }
    }

    const wired = factory?.(database, settings, clock, log)

    expect(wired).toBeInstanceOf(TellInChat)
    expect(factory?.({}, { ...settings, token: '' }, clock, log)).toBeNull()
    // The choice and the user are read from the store: a user it does not know is told nothing, and one it knows reaches Telegram, which is not here
    await expect(
      (wired as TellInChat).handle({ ...job(), userId: '00000000-0000-4000-8000-0000000000ff' })
    ).resolves.toBeUndefined()
    await expect((wired as TellInChat).handle(job())).rejects.toThrow()
  })
})
