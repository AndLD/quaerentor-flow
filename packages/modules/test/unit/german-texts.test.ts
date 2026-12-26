import 'reflect-metadata'
import { NOTIFICATION_KIND } from '@quaerentor/kernel'
import { DATA_REQUEST_REASON, setPreviewLanguages } from '@quaerentor/contracts'
import { dataRequestDetail } from '../../src/notifications/application/data-request-notice.js'
import { renderEmail } from '../../src/notifications/application/email-render.js'
import { titleOf, TITLES } from '../../src/notifications/application/email-titles.js'
import { TellInChat } from '../../src/service-bot/application/tell-in-chat.js'
import { reminderText } from '../../src/service-bot/application/reminder-text.js'
import { LEFT } from '../../src/service-bot/application/setup-stop.js'
import { replyText } from '../../src/service-bot/domain/replies.js'
import { botReplyText } from '../../src/telegram-bots/domain/replies.js'

// Task 26.3: what the service says in German outside the website's messages is written, and is not English, not Ukrainian

const SITE = 'https://example.test'
const KINDS = Object.keys(TITLES) as (keyof typeof TITLES)[]
const CYRILLIC = /\p{Script=Cyrillic}/u

describe('the German texts of the emails and of the two Telegram bots (task 26.3)', () => {
  it('title every kind of notification in German, in no Cyrillic letter, with no kind left in English', () => {
    for (const kind of KINDS) {
      const title = titleOf(kind, 'de')
      expect(title).not.toBe(TITLES[kind].en)
      expect(title).not.toMatch(CYRILLIC)
    }
  })

  it('say the reasons of a blocked data request and the line of the day’s cap in German', () => {
    for (const reason of Object.values(DATA_REQUEST_REASON)) {
      const [, words] = dataRequestDetail({ name: 'example.test', reason }, 'de')
      expect(words).toBeDefined()
      expect(words).not.toMatch(/\b(the|answer|address)\b/)
    }
    expect(dataRequestDetail({ more: 3, day: '2026-12-16' }, 'de')).toEqual([
      '3 weitere Domains wurden am 2026-12-16 gesperrt'
    ])
    expect(dataRequestDetail({ more: 1, day: '2026-12-16' }, 'de')[0]).toContain('1 weitere Domain wurde')
  })

  it('write an email in German, with the address in German, where German is offered', () => {
    setPreviewLanguages(true)
    const email = renderEmail({
      template: NOTIFICATION_KIND.PostAwaitsReview,
      params: { botName: 'Bot', botId: 'b1', runId: 'r1', until: '2026-12-16T12:00:00Z', waitHours: 24 },
      language: 'de',
      siteUrl: SITE
    })
    expect(email.subject).toContain('Ein Beitrag wartet auf Ihre Prüfung')
    expect(email.text).toContain('Der Beitrag wartet 24 Stunden')
    expect(email.text).toContain(`${SITE}/de/app/bots/b1/runs/r1`)
    setPreviewLanguages(false)
  })

  it('answer in German in the chat of the service’s bot and in the bot of a user, formally', () => {
    for (const reply of ['joined', 'moved', 'taken', 'ended', 'stopped', 'notJoined', 'other', 'botMade'] as const) {
      const text = replyText(reply, 'de', SITE, 'meinbot')
      expect(text).not.toBe(replyText(reply, 'en', SITE, 'meinbot'))
      expect(text).not.toMatch(CYRILLIC)
    }
    expect(replyText('botMade', 'de', '', 'meinbot')).toContain('@meinbot')
    for (const reply of ['choose', 'connected', 'shared', 'problem'] as const)
      expect(botReplyText(reply, 'de')).not.toBe(botReplyText(reply, 'en'))
  })

  it('remind in German of every step that is left', () => {
    for (const left of Object.values(LEFT)) {
      const text = reminderText({ kind: 'first-setup', left, path: '/app/bots/new' } as never, 'de', SITE)
      expect(text).not.toMatch(CYRILLIC)
      expect(text).not.toBe(reminderText({ kind: 'first-setup', left, path: '/app/bots/new' } as never, 'en', SITE))
      expect(text).toContain(`${SITE}/de/app/bots/new`)
      expect(text).not.toMatch(/Your bot|go on here/i)
    }
  })

  it('tell in the private chat, in German, that a post waits, until when, with no expiry, and still', async () => {
    const sent: string[] = []
    const log = { debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined }
    const tell = new TellInChat(
      {
        chatOfUser: () => Promise.resolve({ userId: 'u', chatId: '77', name: 'Ann', joinedAt: new Date(0) }),
        leaveOfTelegram: () => Promise.resolve(true)
      },
      {
        updates: () => Promise.resolve([]),
        send: (_chatId, text) => {
          sent.push(text)
          return Promise.resolve()
        }
      },
      (ids) => Promise.resolve(ids),
      () => Promise.resolve({ language: 'de', timeZone: 'Europe/Berlin' }),
      SITE,
      log
    )
    const base = { botId: 'b1', runId: 'r1', botName: 'Energie' }
    const kind = NOTIFICATION_KIND.PostAwaitsReview

    await tell.handle({ userId: 'u', kind, params: { ...base, until: '2026-12-23T10:00:00.000Z' } })
    await tell.handle({ userId: 'u', kind, params: base })
    await tell.handle({ userId: 'u', kind, params: { ...base, reminder: 'true' } })

    expect(sent[0]).toContain('Ein Beitrag von „Energie“ wartet bis 23. Dez. 2026, 11:00 GMT+1 auf Ihre Prüfung')
    expect(sent[0]).toContain(`${SITE}/de/app/bots/b1/runs/r1`)
    expect(sent[1]).toContain('wartet auf Ihre Prüfung, so lange es dauert')
    expect(sent[2]).toContain('wartet noch auf Ihre Prüfung')
  })
})
