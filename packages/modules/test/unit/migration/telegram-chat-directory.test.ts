import { TelegramChatDirectory, TelegramRefused } from '../../../src/migration/index.js'
import { TelegramStub } from '../../support/publishing/telegram-stub.js'

const TOKEN = '555555555:AAcopyBotTokenOfTheTest000000000000'
const ok = (result: unknown): { status: number; body: unknown } => ({ status: 200, body: { ok: true, result } })

describe('the questions of the copy to Telegram', () => {
  const telegram = new TelegramStub()
  let chats: TelegramChatDirectory

  beforeAll(async () => {
    await telegram.start()
    chats = new TelegramChatDirectory(telegram.url)
  })

  afterAll(async () => {
    await telegram.stop()
  })

  it('reads the bot and a chat with the token given, and posts nothing', async () => {
    telegram.queue(ok({ id: 5, username: 'copy_bot' }), ok({ id: -1002, title: 'Test' }), ok({ id: 6 }))

    expect(await chats.bot(TOKEN)).toEqual({ id: 5, username: 'copy_bot' })
    expect(await chats.chat(TOKEN, '-1002')).toEqual({
      id: -1002,
      title: 'Test',
      username: null,
      group: false,
      forum: false
    })
    expect(await chats.bot(TOKEN)).toEqual({ id: 6, username: null })
    expect(telegram.calls.map(({ method, token }) => [method, token])).toEqual([
      ['getMe', TOKEN],
      ['getChat', TOKEN],
      ['getMe', TOKEN]
    ])
  })

  it('tells a group with topics from a channel', async () => {
    telegram.queue(ok({ id: -1002, type: 'supergroup', is_forum: true }), ok({ id: -1003, type: 'channel' }))

    expect(await chats.chat(TOKEN, '-1002')).toMatchObject({ group: true, forum: true })
    expect(await chats.chat(TOKEN, '-1003')).toMatchObject({ group: false, forum: false })
  })

  it.each([
    [{ status: 'creator' }, true, true],
    [{ status: 'administrator', can_post_messages: true, can_delete_messages: true }, true, true],
    [{ status: 'administrator', can_post_messages: true }, true, false],
    [{ status: 'member' }, false, false]
  ])('reads the rights of %j', async (member, post, remove) => {
    telegram.queue(ok(member))

    expect(await chats.rights(TOKEN, -1002, 5)).toEqual({ post, remove })
  })

  it.each([
    ['a refusal', { status: 400, body: { ok: false, description: 'Bad Request: chat not found' } }, 'chat not found'],
    ['an answer it cannot read', ok('text'), 'cannot read'],
    ['no JSON', { status: 502, body: '<html>' }, 'cannot read|no answer']
  ])('says %s without the token', async (_case, reply, said) => {
    telegram.queue(reply)

    const failure = await chats.chat(TOKEN, '@x').catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(TelegramRefused)
    expect(String(failure)).toMatch(new RegExp(said))
    expect(String(failure)).not.toContain('AAcopy')
  })

  it('says no answer without the address when Telegram cannot be reached', async () => {
    const failure = await new TelegramChatDirectory('http://127.0.0.1:1').bot(TOKEN).catch((error: unknown) => error)

    expect(String(failure)).toContain('no answer')
    expect(String(failure)).not.toContain('AAcopy')
  })
})
