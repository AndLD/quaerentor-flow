import { EMAIL_TEMPLATE, setPreviewLanguages } from '@quaerentor/contracts'
import { NOTIFICATION_KIND } from '@quaerentor/kernel'
import { dataRequestDetail } from '../../src/notifications/application/data-request-notice.js'
import { renderEmail } from '../../src/notifications/application/email-render.js'
import { titleOf, TITLES } from '../../src/notifications/application/email-titles.js'
import { reminderText } from '../../src/service-bot/application/reminder-text.js'
import { LEFT } from '../../src/service-bot/application/setup-stop.js'
import { type ChatUser, TellInChat } from '../../src/service-bot/application/tell-in-chat.js'
import { replyText } from '../../src/service-bot/domain/replies.js'
import { botReplyText, chooseChannelKeyboard } from '../../src/telegram-bots/domain/replies.js'

// Task 26.4: what Polish says in the tables of the modules: the emails, the replies of the two Telegram bots, the reminder and the notice of the chat.

const SITE = 'https://example.test'
const CYRILLIC = /\p{Script=Cyrillic}/u
const log = { debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined }

describe('the Polish of the emails (task 26.4)', () => {
  // Polish is offered to nobody until task 26.7: the emails speak it only where the preview is on
  beforeAll(() => {
    setPreviewLanguages(true)
  })
  afterAll(() => {
    setPreviewLanguages(false)
  })

  it('has a title of its own for every kind of notification, in Polish letters and not in English', () => {
    for (const kind of Object.values(NOTIFICATION_KIND)) {
      const title = titleOf(kind, 'pl')
      expect(title).not.toBe(TITLES[kind].en)
      expect(title).not.toMatch(CYRILLIC)
      expect(title.length).toBeGreaterThan(5)
    }
  })

  it('writes an email in Polish, with the subject, the words around the event and the links to the Polish pages', () => {
    const email = renderEmail({
      template: NOTIFICATION_KIND.PostAwaitsReview,
      params: { botId: 'b1', runId: 'r1', waitHours: 24, until: '2026-12-27T10:00:00.000Z', botName: 'Energia' },
      language: 'pl',
      siteUrl: SITE,
      unsubscribeUrl: `${SITE}/unsubscribe`
    })
    expect(email.subject).toBe('Quaerentor Flow: Post czeka na Twoje sprawdzenie')
    expect(email.text).toContain('Post czeka 24 godz.')
    expect(email.text).toContain('Otwórz post')
    expect(email.text).toContain('Przestań wysyłać e-maile z tej grupy')
    expect(email.text).toContain(`${SITE}/pl/app/bots/b1/runs/r1`)
    expect(email.text).not.toMatch(CYRILLIC)
  })

  it('writes the words of the approval and of the legal pages in Polish', () => {
    expect(
      renderEmail({ template: EMAIL_TEMPLATE.Approval, params: {}, language: 'pl', siteUrl: SITE }).text
    ).toContain('Administrator zatwierdził Twoje konto.')
    const legal = renderEmail({
      template: NOTIFICATION_KIND.TermsChanged,
      params: { document: 'privacy', effectiveAt: '2026-12-27T00:00:00.000Z', pl: 'Zmiana' },
      language: 'pl',
      siteUrl: SITE
    })
    expect(legal.text).toContain('Polityka prywatności')
    expect(legal.text).toContain('Od ')
  })

  it('says why a data request was stopped, and how many more domains were blocked in the forms of Polish', () => {
    expect(dataRequestDetail({ name: 'example.test', reason: 'timeout' }, 'pl')).toEqual([
      'example.test',
      'trwało dłużej niż 10 sekund'
    ])
    const more = (count: number): string => dataRequestDetail({ more: count, day: '2026-12-26' }, 'pl')[0] ?? ''
    expect(more(1)).toBe('Zablokowano jeszcze 1 domenę dnia 2026-12-26')
    expect(more(3)).toBe('Zablokowano jeszcze 3 domeny dnia 2026-12-26')
    expect(more(5)).toBe('Zablokowano jeszcze 5 domen dnia 2026-12-26')
    expect(more(22)).toBe('Zablokowano jeszcze 22 domeny dnia 2026-12-26')
  })
})

describe('the Polish of the two Telegram bots, the reminder and the chat (task 26.4)', () => {
  it('has every reply of the service’s bot, with the name of the bot in place and the address of the site', () => {
    for (const reply of ['joined', 'moved', 'taken', 'ended', 'stopped', 'notJoined', 'other', 'botMade'] as const) {
      const text = replyText(reply, 'pl', SITE, 'moj_bot')
      expect(text).not.toBe(replyText(reply, 'en', SITE, 'moj_bot'))
      expect(text).not.toMatch(CYRILLIC)
      expect(text).toContain(SITE)
    }
    expect(replyText('botMade', 'pl', SITE, 'moj_bot')).toContain('@moj_bot')
  })

  it('has every reply of a user’s bot, and the button that chooses a channel', () => {
    for (const reply of ['choose', 'connected', 'shared', 'problem'] as const)
      expect(botReplyText(reply, 'pl')).not.toBe(botReplyText(reply, 'en'))
    expect(JSON.stringify(chooseChannelKeyboard('pl', 7))).toContain('Wybierz lub utwórz kanał')
  })

  it('has the reminder of every step, with the address in Polish', () => {
    for (const left of Object.values(LEFT)) {
      const text = reminderText({ kind: 'first-setup', left, path: '/app/bots/new' } as never, 'pl', SITE)
      expect(text).toContain('Przejdź dalej tutaj:')
      expect(text).toContain(`${SITE}/pl/app/bots/new`)
      expect(text).not.toBe(reminderText({ kind: 'first-setup', left, path: '/app/bots/new' } as never, 'en', SITE))
    }
    for (const step of ['key', 'digest', 'telegram-bot', 'channel', 'post', 'schedule'])
      expect(reminderText({ kind: 'real-work', left: LEFT.Write, step, path: '/app' } as never, 'pl', SITE)).toContain(
        'prawie gotowy do prawdziwej pracy'
      )
  })

  it('tells in the chat, in Polish and in the time zone of the user, that a post waits', async () => {
    const sent: string[] = []
    const user: ChatUser = { language: 'pl', timeZone: 'Europe/Warsaw' }
    const tell = new TellInChat(
      {
        chatOfUser: () => Promise.resolve({ userId: 'u', chatId: '1', name: 'Ann', joinedAt: new Date(0) }),
        leaveOfTelegram: () => Promise.resolve(true)
      },
      { updates: () => Promise.resolve([]), send: (_chat, text) => (sent.push(text), Promise.resolve()) },
      (ids) => Promise.resolve(ids),
      () => Promise.resolve(user),
      SITE,
      log
    )
    const params = { botId: 'b1', runId: 'r1', botName: 'Energia' }
    await tell.handle({
      userId: 'u',
      kind: NOTIFICATION_KIND.PostAwaitsReview,
      params: { ...params, until: '2026-12-23T10:00:00.000Z' }
    })
    await tell.handle({ userId: 'u', kind: NOTIFICATION_KIND.PostAwaitsReview, params })
    await tell.handle({
      userId: 'u',
      kind: NOTIFICATION_KIND.PostAwaitsReview,
      params: { ...params, reminder: 'true' }
    })
    expect(sent[0]).toContain('Post bota „Energia” czeka na Twoje sprawdzenie do 23 gru 2026')
    expect(sent[0]).toContain(`${SITE}/pl/app/bots/b1/runs/r1`)
    expect(sent[1]).toContain('tak długo, jak trzeba')
    expect(sent[2]).toContain('nadal czeka')
    for (const text of sent) expect(text).not.toMatch(CYRILLIC)
  })
})
