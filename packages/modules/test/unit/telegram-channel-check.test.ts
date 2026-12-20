import { CHANNEL_REFUSAL } from '../../src/bots/application/channel-check.js'
import { TelegramChannelCheck } from '../../src/bots/infrastructure/telegram-channel-check.js'
import { TelegramStub } from '../support/publishing/telegram-stub.js'

const TOKEN = '123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw'
const TOPIC = '-1001234567890/42'

type Reply = { status: number; body: unknown }
const ok = (result: unknown): Reply => ({ status: 200, body: { ok: true, result } })
const refused = (status: number, description: string): Reply => ({
  status,
  body: { ok: false, error_code: status, description }
})
const me = ok({ id: 5, is_bot: true })
/** An administrator of a group: Telegram names no right to post there. */
const groupAdmin = ok({ status: 'administrator', can_delete_messages: true })
const forum = ok({ id: -1001234567890, type: 'supergroup', is_forum: true })

describe('the check of a destination’s token against Telegram', () => {
  const telegram = new TelegramStub()
  let check: TelegramChannelCheck

  beforeAll(async () => {
    await telegram.start()
    check = new TelegramChannelCheck(telegram.url)
  })

  beforeEach(() => {
    telegram.calls.length = 0
  })

  afterAll(async () => {
    await telegram.stop()
  })

  it('takes a topic of a group with only the right to delete, asking the group and posting nothing', async () => {
    telegram.queue(me, groupAdmin, forum, ok(true))

    expect(await check.refusalOf(TOKEN, TOPIC)).toBeNull()
    expect(telegram.calls.map(({ method, body }) => [method, body['chat_id'], body['message_thread_id']])).toEqual([
      ['getMe', undefined, undefined],
      ['getChatMember', '-1001234567890', undefined],
      ['getChat', '-1001234567890', undefined],
      ['sendChatAction', '-1001234567890', 42]
    ])
  })

  it.each([
    ['a group with no topics', [ok({ type: 'supergroup' })], CHANNEL_REFUSAL.NotForum],
    [
      'a topic that is gone',
      [forum, refused(400, 'Bad Request: message thread not found')],
      'channel-topic-unavailable'
    ],
    ['a topic that is closed', [forum, refused(400, 'Bad Request: TOPIC_CLOSED')], 'channel-topic-unavailable'],
    ['a limit of requests', [forum, refused(429, 'Too Many Requests')], CHANNEL_REFUSAL.Unavailable],
    ['a chat that Telegram does not show', [refused(400, 'Bad Request: chat not found')], CHANNEL_REFUSAL.NotFound]
  ])('refuses %s', async (_case, replies, refusal) => {
    telegram.queue(me, groupAdmin, ...replies)

    expect(await check.refusalOf(TOKEN, TOPIC)).toBe(refusal)
  })

  it('refuses a bot of the group without the right to delete before it asks of the topic', async () => {
    telegram.queue(me, ok({ status: 'administrator' }))

    expect(await check.refusalOf(TOKEN, TOPIC)).toBe(CHANNEL_REFUSAL.NoDeleteRight)
    expect(telegram.calls).toHaveLength(2)
  })

  it('asks nothing of a topic for a channel', async () => {
    telegram.queue(me, ok({ status: 'creator' }))

    expect(await check.refusalOf(TOKEN, '@news_channel')).toBeNull()
    expect(telegram.calls.map(({ method }) => method)).toEqual(['getMe', 'getChatMember'])
  })
})
