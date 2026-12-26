import { setPreviewLanguages } from '@quaerentor/contracts'
import { NOTIFICATION_KIND } from '@quaerentor/kernel'
import { dataRequestDetail } from '../../src/notifications/application/data-request-notice.js'
import { renderEmail } from '../../src/notifications/application/email-render.js'
import { FRENCH_TITLES } from '../../src/notifications/application/email-titles-fr.js'
import { TITLES, titleOf } from '../../src/notifications/application/email-titles.js'
import { reminderText } from '../../src/service-bot/application/reminder-text.js'
import { LEFT } from '../../src/service-bot/application/setup-stop.js'
import { replyText } from '../../src/service-bot/domain/replies.js'
import { botReplyText } from '../../src/telegram-bots/domain/replies.js'

// Task 26.2: the tables of the service that a language writes by itself hold French, in the words of the website, and no English left in them.

const SITE = 'https://example.test'
const CYRILLIC = /\p{Script=Cyrillic}/u
const REPLIES = ['joined', 'moved', 'taken', 'ended', 'stopped', 'notJoined', 'other', 'botMade'] as const
const BOT_REPLIES = ['choose', 'connected', 'shared', 'problem'] as const
const STEPS = ['key', 'digest', 'telegram-bot', 'channel', 'post', 'schedule'] as const

describe('the French of the emails (task 26.2)', () => {
  beforeAll(() => {
    setPreviewLanguages(true)
  })
  afterAll(() => {
    setPreviewLanguages(false)
  })

  it('has a title for every kind of notification, in French', () => {
    for (const kind of Object.values(NOTIFICATION_KIND)) {
      expect(FRENCH_TITLES[kind]).toBeDefined()
      expect(titleOf(kind, 'fr')).toBe(FRENCH_TITLES[kind])
      expect(FRENCH_TITLES[kind]).not.toMatch(CYRILLIC)
    }
    expect(titleOf(NOTIFICATION_KIND.RunFailed, 'fr')).not.toBe(TITLES[NOTIFICATION_KIND.RunFailed].en)
  })

  it('renders the email of an event with its subject, its words and its ways on in French', () => {
    const email = renderEmail({
      template: NOTIFICATION_KIND.PostPublished,
      params: { botName: 'Bot' },
      language: 'fr',
      siteUrl: SITE,
      unsubscribeUrl: `${SITE}/unsubscribe`
    })
    expect(email.subject).toContain('Une publication est diffusée')
    expect(email.subject).toBe('Quaerentor Flow\u202f: Une publication est diffusée')
    expect(email.text).toContain('Ouvrir le service\u202f: https://example.test/fr/app')
    expect(JSON.stringify(email)).toMatch(/Arrêter les e-mails de ce groupe/)
    expect(JSON.stringify(email)).not.toMatch(CYRILLIC)
  })

  it('says the reasons of a blocked data request, and the count that the cap held back, in French', () => {
    expect(dataRequestDetail({ name: 'example.test', reason: 'timeout' }, 'fr')).toEqual([
      'example.test',
      'a duré plus de 10 secondes'
    ])
    expect(dataRequestDetail({ more: 1, day: '16 déc.' }, 'fr')).toEqual(['1 autre domaine a été bloqué le 16 déc.'])
    expect(dataRequestDetail({ more: 3, day: '16 déc.' }, 'fr')).toEqual([
      '3 autres domaines ont été bloqués le 16 déc.'
    ])
  })
})

describe('the French of the Telegram bots (task 26.2)', () => {
  it('answers the service’s replies in French, with the bot and the site', () => {
    for (const reply of REPLIES) {
      const text = replyText(reply, 'fr', SITE, 'my_bot')
      expect(text).not.toBe(replyText(reply, 'en', SITE, 'my_bot'))
      expect(text).not.toMatch(CYRILLIC)
      expect(text.endsWith(`\n${SITE}`)).toBe(true)
    }
    expect(replyText('botMade', 'fr', SITE, 'my_bot')).toContain('@my_bot')
  })

  it('answers the replies of the user’s bot in French', () => {
    for (const reply of BOT_REPLIES) expect(botReplyText(reply, 'fr')).not.toBe(botReplyText(reply, 'en'))
  })

  it('writes the reminder of every step in French, with the address in the language', () => {
    for (const left of [LEFT.Write, LEFT.StartTest, LEFT.SeePost, LEFT.Choose, LEFT.Where]) {
      const text = reminderText({ kind: 'setup', left, path: '/app/bots/new' } as never, 'fr', SITE)
      expect(text).toContain('Continuer ici')
      expect(text).toContain(`${SITE}/fr/app/bots/new`)
      expect(text).not.toBe(reminderText({ kind: 'setup', left, path: '/app/bots/new' } as never, 'en', SITE))
    }
    for (const step of STEPS) {
      const text = reminderText({ kind: 'guide', left: LEFT.Step, step, path: '/app/guide' } as never, 'fr', SITE)
      expect(text).toMatch(/presque prêt/)
    }
    expect(
      reminderText({ kind: 'guide', left: LEFT.Step, step: 'unknown', path: '/app/guide' } as never, 'fr', SITE)
    ).toMatch(/une étape de la configuration/)
  })
})
