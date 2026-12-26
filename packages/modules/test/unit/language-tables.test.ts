import { BOT_LANGUAGE, type BotLanguage, offeredLanguages, setPreviewLanguages } from '@quaerentor/contracts'
import { NOTIFICATION_KIND } from '@quaerentor/kernel'
import { dataRequestDetail } from '../../src/notifications/application/data-request-notice.js'
import { renderEmail } from '../../src/notifications/application/email-render.js'
import { EMAIL_LANGUAGES, emailLanguageOf, titleOf, TITLES } from '../../src/notifications/application/email-titles.js'
import { sectionOf } from '../../src/library/infrastructure/feed-addresses.js'
import { reminderText } from '../../src/service-bot/application/reminder-text.js'
import { LEFT } from '../../src/service-bot/application/setup-stop.js'
import { incomingOf, REPLY_LANGUAGES, replyLanguageOf } from '../../src/service-bot/domain/incoming.js'
import { replyText } from '../../src/service-bot/domain/replies.js'
import { botReplyText } from '../../src/telegram-bots/domain/replies.js'
import { botUpdateOf, REPLY_LANGUAGES as BOT_REPLY_LANGUAGES } from '../../src/telegram-bots/domain/updates.js'
import { LANGUAGE_PACKS } from '../../src/writing/domain/language-pack.js'
import { dateTextOf, POST_LANGUAGE, weekdayNameOf } from '../../src/writing/domain/render-post.js'

// Task 26.1: every table by language of the service holds all six languages. The typecheck refuses a missing one where the table is typed by the
// list; these tests read each table at run time, so that one that is typed by hand or with a gap cannot lose a language unseen.

const ALL: readonly BotLanguage[] = Object.values(BOT_LANGUAGE)
const AT = new Date('2026-12-16T10:30:00Z')
const SITE = 'https://example.test'

describe('the lists of languages that a domain keeps by itself, since it imports no contract', () => {
  it('are the six of the contracts, in the same order', () => {
    expect(Object.values(POST_LANGUAGE)).toEqual(ALL)
    expect([...REPLY_LANGUAGES]).toEqual(ALL)
    expect([...BOT_REPLY_LANGUAGES]).toEqual(ALL)
    expect([...EMAIL_LANGUAGES]).toEqual(ALL)
  })
})

describe.each(ALL)('every table by language, in %s (task 26.1)', (language) => {
  it('holds the pack of the language of a post, its dates and its weekdays', () => {
    expect(LANGUAGE_PACKS[language].name.length).toBeGreaterThan(0)
    expect(dateTextOf(AT, { timeZone: 'Europe/Kyiv', language })).toMatch(/16/)
    expect(weekdayNameOf(AT, { timeZone: 'Europe/Kyiv', language }).length).toBeGreaterThan(2)
  })

  it('holds the replies of the two Telegram bots, each with a text', () => {
    for (const reply of ['joined', 'moved', 'taken', 'ended', 'stopped', 'notJoined', 'other', 'botMade'] as const)
      expect(replyText(reply, language, SITE, 'bot').length).toBeGreaterThan(0)
    for (const reply of ['choose', 'connected', 'shared', 'problem'] as const)
      expect(botReplyText(reply, language).length).toBeGreaterThan(0)
  })

  it('holds the reminder, with the address in the language', () => {
    const text = reminderText({ kind: 'first-setup', left: LEFT.Write, path: '/app/bots/new' } as never, language, SITE)
    expect(text).toContain(`${SITE}/${language}/app/bots/new`)
  })

  it('holds the email of an event, with a subject, and the titles and the reasons of a data request', () => {
    const email = renderEmail({
      template: NOTIFICATION_KIND.RunFailed,
      params: { botName: 'Bot' },
      language,
      siteUrl: SITE
    })
    expect(email.subject.length).toBeGreaterThan(0)
    expect(titleOf(NOTIFICATION_KIND.RunFailed, emailLanguageOf(language)).length).toBeGreaterThan(0)
    expect(dataRequestDetail({ name: 'example.test', reason: 'timeout' }, emailLanguageOf(language))).toHaveLength(2)
    expect(dataRequestDetail({ more: 3, day: '2026-12-16' }, emailLanguageOf(language))).toHaveLength(1)
  })

  it('holds the section of a site that its feed is looked for in', () => {
    expect(sectionOf('https://example.test/rss', language)).toBe(`https://example.test/${language}/rss`)
  })
})

describe('the languages of the replies of the bots, which a Telegram account names by its code (task 26.1)', () => {
  it('are the three of everyone while the others are hidden: a person whose Telegram is in French is answered in English', () => {
    expect(replyLanguageOf('fr-FR')).toBe('en')
    expect(replyLanguageOf('pl')).toBe('en')
    expect(replyLanguageOf('de-AT')).toBe('en')
    expect(replyLanguageOf('uk-UA')).toBe('uk')
  })

  it('include French, German and Polish where they are offered, and an account’s own language always', () => {
    expect(replyLanguageOf('fr-FR', ALL as never)).toBe('fr')
    expect(replyLanguageOf('de', ALL as never)).toBe('de')
    expect(replyLanguageOf('PL', ALL as never)).toBe('pl')
    expect(replyLanguageOf('pl', REPLY_LANGUAGES)).toBe('pl')
    expect(replyLanguageOf('ja', ALL as never)).toBe('en')
  })

  it('are chosen for the updates by the list that the caller offers', () => {
    const message = {
      update_id: 1,
      message: { chat: { id: 5, type: 'private' }, from: { first_name: 'Ann', language_code: 'fr' }, text: '/stop' }
    }
    expect(incomingOf(message)).toMatchObject({ said: { kind: 'stop', language: 'en' } })
    expect(incomingOf(message, offeredLanguages())).toMatchObject({ said: { kind: 'stop', language: 'en' } })
    expect(incomingOf(message, ALL as never)).toMatchObject({ said: { kind: 'stop', language: 'fr' } })
    expect(botUpdateOf({ update_id: 2 }, ALL as never)).toEqual({ id: 2 })
  })
})

describe('the titles of the emails of French, German and Polish (task 26.1)', () => {
  it('are English for every kind until tasks 26.2, 26.3 and 26.4 write them, and never another language’s', () => {
    for (const kind of Object.values(NOTIFICATION_KIND)) {
      expect(titleOf(kind, 'fr')).toBe(TITLES[kind].en)
      expect(titleOf(kind, 'de')).toBe(TITLES[kind].en)
      expect(titleOf(kind, 'pl')).toBe(TITLES[kind].en)
      expect(titleOf(kind, 'ru')).toBe(TITLES[kind].ru)
    }
  })

  it('are chosen for an account’s language when the emails know it, else English', () => {
    expect(EMAIL_LANGUAGES.map((known) => emailLanguageOf(known))).toEqual(['uk', 'en', 'ru', 'en', 'en', 'en'])
    setPreviewLanguages(true)
    expect(EMAIL_LANGUAGES.map((known) => emailLanguageOf(known))).toEqual([...EMAIL_LANGUAGES])
    setPreviewLanguages(false)
    expect(emailLanguageOf('ja')).toBe('en')
    expect(emailLanguageOf('')).toBe('en')
  })
})
