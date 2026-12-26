import { BOT_LANGUAGE, offeredLanguages } from '@quaerentor/contracts'
import { incomingOf, replyLanguageOf } from '../../src/service-bot/domain/incoming.js'
import { type Reply, replyText } from '../../src/service-bot/domain/replies.js'
import { type BotReply, botReplyText, chooseChannelKeyboard } from '../../src/telegram-bots/domain/replies.js'
import { botUpdateOf } from '../../src/telegram-bots/domain/updates.js'

const UKRAINIAN_LETTERS = /[іїєґІЇЄҐ]/
const SERVICE_REPLIES: readonly Reply[] = [
  'joined',
  'moved',
  'taken',
  'ended',
  'stopped',
  'notJoined',
  'other',
  'botMade'
]
const BOT_REPLIES: readonly BotReply[] = ['choose', 'connected', 'shared', 'problem']

describe('the language of the replies of the bots (I-91)', () => {
  it.each([
    ['uk', 'uk'],
    ['uk-UA', 'uk'],
    ['ru', 'ru'],
    ['ru-RU', 'ru'],
    ['en', 'en'],
    ['de', 'de'],
    ['ja', 'en'],
    [undefined, 'en']
  ])('reads %s of Telegram or of an account as %s', (code, language) => {
    expect(replyLanguageOf(code)).toBe(language)
  })

  it('has the languages of the contracts, and no other, and offers all six to everyone (tasks 26.1 and 26.7)', () => {
    expect(Object.values(BOT_LANGUAGE).sort()).toEqual(['de', 'en', 'fr', 'pl', 'ru', 'uk'])
    expect(offeredLanguages()).toEqual(['uk', 'en', 'ru', 'fr', 'de', 'pl'])
  })

  it.each([
    ['uk', 'uk'],
    ['ru', 'ru'],
    ['fr', 'fr'],
    ['de-AT', 'de'],
    ['pl', 'pl'],
    ['ja', 'en']
  ])('answers the service bot in the language_code %s with %s', (code, language) => {
    const message = (text: string): object => ({
      update_id: 1,
      message: { chat: { id: 7, type: 'private' }, from: { first_name: 'Ann', language_code: code }, text }
    })
    expect(incomingOf(message('/start abc')).said).toMatchObject({ kind: 'start', language })
    expect(incomingOf(message('/stop')).said).toMatchObject({ kind: 'stop', language })
    expect(incomingOf(message('hello')).said).toMatchObject({ kind: 'other', language })
    expect(
      incomingOf({
        update_id: 2,
        managed_bot: { user: { id: 7, language_code: code }, bot: { id: 9, username: 'b_bot', first_name: 'B' } }
      }).said
    ).toMatchObject({ kind: 'managed', language })
  })

  it.each([
    ['uk', 'uk'],
    ['ru', 'ru'],
    ['fr', 'fr'],
    ['ja', 'en']
  ])('answers the connecting bot in the language_code %s with %s', (code, language) => {
    const said = botUpdateOf({
      update_id: 3,
      message: { date: 1, chat: { id: 7, type: 'private' }, from: { id: 7, language_code: code } }
    }).said
    expect(said).toMatchObject({ kind: 'message', language })
  })

  it.each(SERVICE_REPLIES)(
    'says %s of the service bot in Russian, without Ukrainian letters, unlike English',
    (reply) => {
      const ru = replyText(reply, 'ru', 'https://flow.example', 'ann_bot')
      expect(ru).not.toMatch(UKRAINIAN_LETTERS)
      expect(ru).toMatch(/[а-яё]/)
      expect(ru).not.toBe(replyText(reply, 'en', 'https://flow.example', 'ann_bot'))
      expect(ru).not.toBe(replyText(reply, 'uk', 'https://flow.example', 'ann_bot'))
      expect(ru).not.toContain('{bot}')
      expect(ru.endsWith('\nhttps://flow.example')).toBe(true)
    }
  )

  it('names the bot made in Russian and keeps the commands as they are', () => {
    expect(replyText('botMade', 'ru', '', 'ann_bot')).toContain('@ann_bot')
    expect(replyText('joined', 'ru', '')).toContain('/stop')
  })

  it.each(BOT_REPLIES)(
    'says %s of the connecting bot in Russian, without Ukrainian letters, unlike English',
    (reply) => {
      const ru = botReplyText(reply, 'ru')
      expect(ru).not.toMatch(UKRAINIAN_LETTERS)
      expect(ru).toMatch(/[а-яё]/)
      expect(ru).not.toBe(botReplyText(reply, 'en'))
      expect(ru).not.toBe(botReplyText(reply, 'uk'))
    }
  )

  it('labels the button of the channel in Russian', () => {
    const [[button]] = (chooseChannelKeyboard('ru', 5) as { keyboard: { text: string }[][] }).keyboard as [
      { text: string }[]
    ]
    expect(button?.text).not.toMatch(UKRAINIAN_LETTERS)
    expect(button?.text).not.toBe(
      (chooseChannelKeyboard('en', 5) as { keyboard: { text: string }[][] }).keyboard[0]?.[0]?.text
    )
  })
})
