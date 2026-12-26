import 'reflect-metadata'
import { setPreviewLanguages } from '@quaerentor/contracts'
import { NOTIFICATION_KIND } from '@quaerentor/kernel'
import { dataRequestDetail } from '../../src/notifications/application/data-request-notice.js'
import { renderEmail } from '../../src/notifications/application/email-render.js'
import { FRENCH_TITLES } from '../../src/notifications/application/email-titles-fr.js'
import { TITLES, titleOf } from '../../src/notifications/application/email-titles.js'
import { reminderText } from '../../src/service-bot/application/reminder-text.js'
import { LEFT } from '../../src/service-bot/application/setup-stop.js'
import { replyText } from '../../src/service-bot/domain/replies.js'
import { TellInChat } from '../../src/service-bot/application/tell-in-chat.js'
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

  it('says how long a post waits for review, that it has no end, and that it still waits, in French', () => {
    const render = (params: Record<string, string | number>): string =>
      renderEmail({
        template: NOTIFICATION_KIND.PostAwaitsReview,
        params: { botId: 'b', runId: 'r', ...params },
        language: 'fr',
        siteUrl: SITE
      }).text
    expect(render({ until: '2026-12-23T10:00:00.000Z', waitHours: 24 })).toContain(
      'La publication attend 24 heures\u202f; ensuite la règle du bot pour la fin de l’attente s’applique.'
    )
    expect(render({})).toContain('La publication attend que vous la publiiez ou l’écartiez.')
    expect(render({ reminder: 'true' })).toContain('Une publication attend toujours votre relecture')
    expect(render({ reminder: 'true' })).toContain('attend toujours votre relecture\u202f: publiez-la ou écartez-la.')
  })

  it('says when a maintenance starts and ends, which legal page changed and from when, and the approval of an account, in French', () => {
    const maintenance = renderEmail({
      template: NOTIFICATION_KIND.MaintenanceAnnounced,
      params: { startsAt: '2026-12-23T10:00:00.000Z', expectedEnd: '2026-12-23T12:00:00.000Z' },
      language: 'fr',
      siteUrl: SITE
    }).text
    expect(maintenance).toMatch(/À partir de .*UTC · fin prévue .*UTC/)
    const terms = renderEmail({
      template: NOTIFICATION_KIND.TermsChanged,
      params: { document: 'terms', effectiveAt: '2026-12-30T00:00:00.000Z', fr: 'Une nouvelle version.' },
      language: 'fr',
      siteUrl: SITE
    }).text
    expect(terms).toContain('Conditions d’utilisation · À partir de')
    expect(terms).toContain('Une nouvelle version.')
    const approval = renderEmail({ template: 'approval', params: {}, language: 'fr', siteUrl: SITE })
    expect(approval.text).toContain('Un administrateur a approuvé votre compte. Vous pouvez vous connecter maintenant.')
    const bot = renderEmail({
      template: NOTIFICATION_KIND.PlacedBotChanged,
      params: { botId: 'b' },
      language: 'fr',
      siteUrl: SITE
    }).text
    expect(bot).toContain('Ouvrir le bot dans la bibliothèque de bots de l’administration')
    const landing = renderEmail({
      template: NOTIFICATION_KIND.BotLibraryOnLanding,
      params: { botId: 'b' },
      language: 'fr',
      siteUrl: SITE
    }).text
    expect(landing).toContain('Ouvrir la page d’accueil')
    const promoted = renderEmail({
      template: NOTIFICATION_KIND.BotLibraryPromoted,
      params: { botId: 'b' },
      language: 'fr',
      siteUrl: SITE
    }).text
    expect(promoted).toContain('Ouvrir la page publique du bot')
    const cookies = renderEmail({
      template: NOTIFICATION_KIND.TermsChanged,
      params: { document: 'privacy' },
      language: 'fr',
      siteUrl: SITE
    }).text
    expect(cookies).toContain('Politique de confidentialité')
    expect(
      renderEmail({
        template: NOTIFICATION_KIND.TermsChanged,
        params: { document: 'cookies' },
        language: 'fr',
        siteUrl: SITE
      }).text
    ).toContain('Information sur les cookies')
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

  it('tells a post that waits for review in the private chat, in French, in the time zone of the user', async () => {
    const sent: string[] = []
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
      () => Promise.resolve({ language: 'fr', timeZone: 'Europe/Kyiv' }),
      SITE,
      { debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined }
    )
    const params = { botId: 'b1', runId: 'r1', botName: 'Énergie' }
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
    expect(sent[0]).toMatch(
      /^Une publication de « Énergie » attend votre relecture jusqu’au 23 déc\. 2026.*Ouvrez-la pour la lire/
    )
    expect(sent[0]).toContain(`${SITE}/fr/app/bots/b1/runs/r1`)
    expect(sent[1]).toContain('attend votre relecture, aussi longtemps qu’il le faut')
    expect(sent[2]).toContain('attend toujours votre relecture')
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
