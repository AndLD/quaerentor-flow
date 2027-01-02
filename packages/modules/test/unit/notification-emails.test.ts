import { randomBytes } from 'node:crypto'
import { SendEmailCommand } from '@aws-sdk/client-sesv2'
import { jest } from '@jest/globals'
import { DATA_REQUEST_REASON, EMAIL_RETRY, EMAIL_STATUS, EMAIL_TEMPLATE } from '@quaerentor/contracts'
import { type Logger, NOTIFICATION_KIND, PassingFailure, SecretRefused } from '@quaerentor/kernel'
import { QueuedApprovalNotice } from '../../src/accounts/infrastructure/queued-approval-notice.js'
import { EmailEvents } from '../../src/notifications/application/email-events.js'
import type { SnsMessage, SnsVerifier } from '../../src/notifications/application/sns-messages.js'
import { EmailLog } from '../../src/notifications/application/email-log.js'
import { renderEmail } from '../../src/notifications/application/email-render.js'
import { TITLES } from '../../src/notifications/application/email-titles.js'
import { NotificationChoices } from '../../src/notifications/application/notification-choices.js'
import { NotificationEmails } from '../../src/notifications/application/notification-emails.js'
import { UnsubscribeLinks } from '../../src/notifications/application/unsubscribe-links.js'
import { confirmSubscription } from '../../src/notifications/infrastructure/confirm-subscription.js'
import { createEmailSender } from '../../src/notifications/infrastructure/create-email-sender.js'
import { LoggedEmailSender } from '../../src/notifications/infrastructure/logged-email-sender.js'
import { SesEmailSender } from '../../src/notifications/infrastructure/ses-email-sender.js'
import {
  createEmailCounts,
  createEmailEvents,
  createEmailSwitches,
  createEmailLog,
  createNotificationEmails,
  createUnsubscribeLinks
} from '../../src/notifications/email-services.js'
import { createNotificationChoices, createNotifications } from '../../src/notifications/notifications.module.js'
import { SymmetricSecretCipher } from '../../src/secrets/symmetric-secret-cipher.js'
import { InMemoryJobQueue } from '../../src/queue/index.js'
import { MemoryChoices } from '../support/notifications/memory-notifications.js'
import {
  type EmailControls,
  emailControls,
  MemoryEmailLog,
  MemoryRecipients,
  RecordingSender
} from '../support/notifications/memory-emails.js'
import { changedRecord } from '../support/changed-record.js'

const ann = '00000000-0000-4000-8000-0000000000a1'
const bob = '00000000-0000-4000-8000-0000000000b1'
const SITE = 'https://news.example'

interface Spy {
  readonly logger: Logger
  readonly info: jest.Mock
  readonly warn: jest.Mock
  readonly error: jest.Mock
}

function spyLogger(): Spy {
  const info = jest.fn()
  const warn = jest.fn()
  const error = jest.fn()
  return { logger: { debug: jest.fn(), info, warn, error }, info, warn, error }
}

interface SetUp {
  sender: RecordingSender
  store: MemoryEmailLog
  log: EmailLog
  links: UnsubscribeLinks
  choices: NotificationChoices
  emails: NotificationEmails
  out: Spy
  controls: EmailControls
}

function setUp(delivers = true): SetUp {
  const sender = new RecordingSender(delivers)
  const store = new MemoryEmailLog()
  const log = new EmailLog(
    store,
    { now: () => new Date('2026-12-21T10:00:00Z') },
    () => `00000000-0000-4000-8000-${String(store.kept.length + 1).padStart(12, '0')}`
  )
  const links = new UnsubscribeLinks(new SymmetricSecretCipher(randomBytes(32).toString('base64url')), SITE)
  const choiceRepository = new MemoryChoices()
  const choices = new NotificationChoices(choiceRepository, () => Promise.resolve(false), true)
  const recipients = new MemoryRecipients({
    [ann]: { email: 'ann@example.com', language: 'uk' },
    [bob]: { email: 'bob@example.com', language: 'en' }
  })
  const out = spyLogger()
  const controls = emailControls(out.logger, { now: () => new Date('2026-12-21T10:00:00Z') })
  const emails = new NotificationEmails(
    recipients,
    sender,
    log,
    links,
    choices.whoWants,
    controls.switches,
    controls.counts,
    SITE,
    out.logger
  )
  return { sender, store, log, links, choices, emails, out, controls }
}

describe('the email of a notification', () => {
  it('has the words of the kind in the language of its user, and the ways on from it', () => {
    const uk = renderEmail({
      template: NOTIFICATION_KIND.RunFailed,
      params: { botName: 'Енергія', reason: 'no key' },
      language: 'uk',
      siteUrl: SITE,
      unsubscribeUrl: `${SITE}/uk/unsubscribe?token=t`
    })

    expect(uk.subject).toBe('Quaerentor Flow: Запуск не вдався')
    expect(uk.text).toContain('Енергія · no key')
    expect(uk.text).toContain(`${SITE}/uk/app`)
    expect(uk.text).toContain(`${SITE}/uk/app/settings/notifications`)
    expect(uk.text).toContain(`${SITE}/uk/unsubscribe?token=t`)
    const en = renderEmail({ template: NOTIFICATION_KIND.RunFailed, params: {}, language: 'ja', siteUrl: SITE })
    expect(en.subject).toBe('Quaerentor Flow: A run failed')
    expect(en.text).not.toContain('unsubscribe')
  })

  it('says every kind in each language, sends an admin to the admin area, and escapes what an event names', () => {
    for (const kind of Object.values(NOTIFICATION_KIND)) {
      expect(TITLES[kind].uk).not.toBe(TITLES[kind].en)
      expect(TITLES[kind].ru).not.toBe(TITLES[kind].en)
      expect(TITLES[kind].ru).not.toBe(TITLES[kind].uk)
      expect(TITLES[kind].ru).not.toMatch(/[іїєґІЇЄҐ]/)
    }
    const admin = renderEmail({
      template: NOTIFICATION_KIND.FreeTierNearLimit,
      params: { resource: '<b>database</b>', percent: 85 },
      language: 'en',
      siteUrl: SITE
    })
    expect(admin.text).toContain(`${SITE}/en/admin`)
    expect(admin.text).toContain('85%')
    expect(admin.html).toContain('&#60;b&#62;database&#60;/b&#62;')
    expect(admin.html).not.toContain('<b>')
  })

  it('writes the email in Russian for an account in Russian, with the Russian words and the links of /ru/', () => {
    const ru = renderEmail({
      template: NOTIFICATION_KIND.RunFailed,
      params: { botName: 'Энергия', reason: 'no key' },
      language: 'ru',
      siteUrl: SITE,
      unsubscribeUrl: `${SITE}/ru/unsubscribe?token=t`
    })

    expect(ru.subject).toBe('Quaerentor Flow: Запуск не удался')
    expect(ru.text).toContain('Энергия · no key')
    expect(ru.text).toContain(`Открыть сервис: ${SITE}/ru/app`)
    expect(ru.text).toContain(`Настроить уведомления: ${SITE}/ru/app/settings/notifications`)
    expect(ru.text).toContain(`Больше не присылать письма этой группы: ${SITE}/ru/unsubscribe?token=t`)
    expect(ru.text).not.toMatch(/[іїєґ]/)
    const admin = renderEmail({
      template: NOTIFICATION_KIND.FreeTierNearLimit,
      params: {},
      language: 'ru',
      siteUrl: SITE
    })
    expect(admin.text).toContain(`${SITE}/ru/admin`)
    const approval = renderEmail({ template: EMAIL_TEMPLATE.Approval, params: {}, language: 'ru', siteUrl: SITE })
    expect(approval.subject).toBe('Quaerentor Flow: Вас впустили в сервис')
    expect(approval.text).toContain(`${SITE}/ru/sign-in`)
  })

  it('says why a data request was blocked in words in each language, and how many more domains the cap held back (I-172)', () => {
    const render = (params: Record<string, string | number>, language: string): string =>
      renderEmail({ template: NOTIFICATION_KIND.DataRequestBlocked, params, language, siteUrl: SITE }).text
    const words = { uk: new Set<string>(), en: new Set<string>(), ru: new Set<string>() }
    for (const reason of Object.values(DATA_REQUEST_REASON)) {
      for (const language of ['uk', 'en', 'ru'] as const) {
        const text = render({ name: 'evil.example', reason }, language)
        expect(text).toContain('evil.example · ')
        expect(text).not.toContain(reason)
        words[language].add(text.split('\n')[1] ?? '')
      }
    }
    expect(words.uk.size).toBe(Object.values(DATA_REQUEST_REASON).length)
    expect(words.en.size).toBe(Object.values(DATA_REQUEST_REASON).length)
    expect(words.ru.size).toBe(Object.values(DATA_REQUEST_REASON).length)
    for (const word of words.ru) expect(word).not.toMatch(/[іїєґ]/)
    expect(render({ name: 'evil.example', reason: 'blocked-domain' }, 'ru')).toContain(
      'evil.example · домен заблокирован'
    )
    expect(render({ name: 'evil.example', reason: 'blocked-domain' }, 'uk')).toContain(
      'evil.example · домен заблоковано'
    )
    expect(render({ name: 'evil.example', reason: 'timeout' }, 'en')).toContain(
      'evil.example · took longer than 10 seconds'
    )
    // A notice with no domain, or with a reason this version does not know, keeps what it has
    expect(render({ reason: 'new-reason' }, 'en')).toContain('new-reason')
    expect(render({ name: 'evil.example' }, 'en').split('\n')[1]).toBe('evil.example')
    expect(render({ more: 1, day: '2026-12-23' }, 'en')).toContain('1 more domain was blocked on 2026-12-23')
    expect(render({ more: 7, day: '2026-12-23' }, 'en')).toContain('7 more domains were blocked on 2026-12-23')
    expect(render({ more: 1, day: '2026-12-23' }, 'uk')).toContain('Ще 1 домен заблоковано 2026-12-23')
    expect(render({ more: 3, day: '2026-12-23' }, 'uk')).toContain('Ще 3 домени заблоковано 2026-12-23')
    expect(render({ more: 5, day: '2026-12-23' }, 'uk')).toContain('Ще 5 доменів заблоковано 2026-12-23')
    expect(render({ more: 1, day: '2026-12-23' }, 'ru')).toContain('Ещё 1 домен заблокирован 2026-12-23')
    expect(render({ more: 2, day: '2026-12-23' }, 'ru')).toContain('Ещё 2 домена заблокировано 2026-12-23')
    expect(render({ more: 5, day: '2026-12-23' }, 'ru')).toContain('Ещё 5 доменов заблокировано 2026-12-23')
    expect(render({ more: 21, day: '2026-12-23' }, 'ru')).toContain('Ещё 21 домен заблокирован 2026-12-23')
  })

  it('says when a maintenance starts and when it is expected to end, in UTC and in the language of the person (task 14.6)', () => {
    const params = { startsAt: '2026-12-24T10:00:00.000Z', expectedEnd: '2026-12-24T12:30:00.000Z' }
    const en = renderEmail({ template: NOTIFICATION_KIND.MaintenanceAnnounced, params, language: 'en', siteUrl: SITE })
    const uk = renderEmail({ template: NOTIFICATION_KIND.MaintenanceAnnounced, params, language: 'uk', siteUrl: SITE })
    const ru = renderEmail({ template: NOTIFICATION_KIND.MaintenanceAnnounced, params, language: 'ru', siteUrl: SITE })
    const noEnd = renderEmail({
      template: NOTIFICATION_KIND.MaintenanceStarted,
      params: { startsAt: params.startsAt },
      language: 'en',
      siteUrl: SITE
    })

    expect(en.text).toMatch(/From Dec 24, 2026.*10:00 AM UTC · expected end Dec 24, 2026.*12:30 PM UTC/)
    expect(uk.text).toMatch(/З 24 груд\. 2026.*10:00 UTC · очікуване завершення 24 груд\. 2026.*12:30 UTC/)
    expect(ru.text).toMatch(/С 24 дек\. 2026.*10:00 UTC · ожидаемое завершение 24 дек\. 2026.*12:30 UTC/)
    expect(noEnd.text).toContain('From Dec 24, 2026')
    expect(noEnd.text).not.toContain('expected end')
  })

  it('names the bot and opens its public page for a bot recommended, and the landing page for one chosen for it, in each language (I-200)', () => {
    const params = { botName: 'News', botId: 'bot-1' }
    const email = (
      template: typeof NOTIFICATION_KIND.BotLibraryPromoted | typeof NOTIFICATION_KIND.BotLibraryOnLanding,
      language: string
    ): ReturnType<typeof renderEmail> => renderEmail({ template, params, language, siteUrl: SITE })

    const promoted = email(NOTIFICATION_KIND.BotLibraryPromoted, 'en')
    expect(promoted.subject).toBe('Quaerentor Flow: A bot of yours is recommended in the bots library')
    expect(promoted.text).toContain('News')
    expect(promoted.text).toContain(`Open the bot’s public page: ${SITE}/en/bots-library/bot-1`)
    expect(promoted.text).toContain(`${SITE}/en/app/settings/notifications`)
    expect(email(NOTIFICATION_KIND.BotLibraryPromoted, 'uk').text).toContain(
      `Відкрити публічну сторінку бота: ${SITE}/uk/bots-library/bot-1`
    )
    expect(email(NOTIFICATION_KIND.BotLibraryPromoted, 'ru').text).toContain(
      `Открыть публичную страницу бота: ${SITE}/ru/bots-library/bot-1`
    )

    const landing = email(NOTIFICATION_KIND.BotLibraryOnLanding, 'en')
    expect(landing.subject).toBe('Quaerentor Flow: A bot of yours was chosen for the landing page')
    expect(landing.text).toContain('News')
    expect(landing.text).toContain(`Open the landing page: ${SITE}/en\n`)
    expect(email(NOTIFICATION_KIND.BotLibraryOnLanding, 'uk').subject).toContain('обрано для головної сторінки')
    expect(email(NOTIFICATION_KIND.BotLibraryOnLanding, 'ru').text).toContain(`Открыть главную страницу: ${SITE}/ru\n`)
  })

  it("names the bot and opens it in the admin's bots library, found by its id, in each language (I-208)", () => {
    const params = { botName: 'News', botId: 'bot-1' }
    const email = (language: string): ReturnType<typeof renderEmail> =>
      renderEmail({ template: NOTIFICATION_KIND.PlacedBotChanged, params, language, siteUrl: SITE })

    expect(email('en').subject).toBe('Quaerentor Flow: A bot that you promoted or put on the landing page was changed')
    expect(email('en').text).toContain('News')
    expect(email('en').text).toContain(
      `Open the bot in the admin’s bots library: ${SITE}/en/admin/bots-library?search=bot-1`
    )
    expect(email('uk').text).toContain(
      `Відкрити бота в бібліотеці ботів адмінки: ${SITE}/uk/admin/bots-library?search=bot-1`
    )
    expect(email('ru').subject).toContain('изменён')
  })

  it('says which legal page changed, from when and what changed in the language of the person, and what a cancellation cancels (I-154)', () => {
    const params = {
      document: 'privacy',
      version: '2026-12-29',
      effectiveAt: '2026-12-29T09:00:00.000Z',
      uk: 'Додали розділ про Telegram',
      en: 'A section on Telegram is added'
    }
    const en = renderEmail({ template: NOTIFICATION_KIND.TermsChanged, params, language: 'en', siteUrl: SITE })
    const uk = renderEmail({ template: NOTIFICATION_KIND.TermsChanged, params, language: 'uk', siteUrl: SITE })
    const ru = renderEmail({ template: NOTIFICATION_KIND.TermsChanged, params, language: 'ru', siteUrl: SITE })
    const ruWritten = renderEmail({
      template: NOTIFICATION_KIND.TermsChanged,
      params: { ...params, ru: 'Добавили раздел о Telegram' },
      language: 'ru',
      siteUrl: SITE
    })
    const cancelled = renderEmail({
      template: NOTIFICATION_KIND.TermsChangeCancelled,
      params,
      language: 'en',
      siteUrl: SITE
    })

    expect(en.subject).toContain('the privacy policy')
    expect(en.text).toMatch(/Privacy policy · From Dec 29, 2026.*9:00 AM UTC · A section on Telegram is added/)
    expect(uk.text).toMatch(/Політика приватності · З 29 груд\. 2026.*09:00 UTC · Додали розділ про Telegram/)
    expect(ru.text).toMatch(/Политика конфиденциальности · С 29 дек\. 2026.*09:00 UTC · Додали розділ про Telegram/)
    expect(ruWritten.text).toContain('Добавили раздел о Telegram')
    expect(ruWritten.text).not.toContain('Додали')
    expect(en.text).not.toContain('Додали')
    expect(cancelled.subject).toContain('is cancelled')
    expect(cancelled.text).toContain('Privacy policy · A section on Telegram is added')
    expect(cancelled.text).not.toContain('From Dec')
  })

  it('welcomes a person of the waiting list who was let in', () => {
    const email = renderEmail({ template: EMAIL_TEMPLATE.Approval, params: {}, language: 'en', siteUrl: SITE })
    expect(email.subject).toBe('Quaerentor Flow: You are let in')
    expect(email.text).toContain(`${SITE}/en/sign-in`)
    expect(email.text).not.toContain('notifications')
  })
})

describe('the sending of the emails', () => {
  it('sends to the address of the user, in their language, with a link that stops the group, and logs it', async () => {
    const { sender, store, emails } = setUp()

    await emails.send({ userId: ann, template: NOTIFICATION_KIND.RunFailed, params: { botName: 'News' } })

    expect(sender.sent).toHaveLength(1)
    const [email] = sender.sent
    expect(email).toMatchObject({ to: 'ann@example.com', subject: 'Quaerentor Flow: Запуск не вдався' })
    expect(email?.unsubscribeUrl).toMatch(new RegExp(`^${SITE}/api/notifications/unsubscribe\\?token=`))
    expect(email?.text).toContain(`${SITE}/uk/unsubscribe?token=`)
    expect(store.kept).toMatchObject([{ userId: ann, template: 'run.failed', status: 'sent', messageId: 'm1' }])
    expect(JSON.stringify(store.kept)).not.toContain('example.com')
  })

  it('sends nothing to a person who switched the group off, and still sends what cannot be switched off', async () => {
    const { sender, choices, emails } = setUp()
    await choices.choose(ann, { scope: 'group', group: 'bots_and_runs', channel: 'email', enabled: false })
    await choices.choose(ann, { scope: 'event', kind: 'run.failed', channel: 'app', enabled: false })

    await emails.send({ userId: ann, template: NOTIFICATION_KIND.RunFailed, params: {} })
    await emails.send({ userId: ann, template: NOTIFICATION_KIND.BotPaused, params: {} })
    await emails.send({ userId: ann, template: NOTIFICATION_KIND.PasswordChanged, params: {} })
    await emails.send({ userId: bob, template: NOTIFICATION_KIND.RunFailed, params: {} })

    expect(sender.sent.map(({ to, subject }) => [to, subject])).toEqual([
      ['ann@example.com', 'Quaerentor Flow: Ваш пароль змінено'],
      ['bob@example.com', 'Quaerentor Flow: A run failed']
    ])
  })

  it('gives no unsubscribe link in the email of what cannot be switched off', async () => {
    const { sender, emails } = setUp()

    await emails.send({ userId: bob, template: NOTIFICATION_KIND.AccountBlocked, params: {} })

    expect(sender.sent[0]?.unsubscribeUrl).toBeUndefined()
    expect(sender.sent[0]?.text).not.toContain('unsubscribe')
  })

  it('sends nothing to an account that is gone, and sends the approval with no link to stop it', async () => {
    const { sender, emails } = setUp()

    await emails.send({
      userId: '00000000-0000-4000-8000-0000000000ff',
      template: NOTIFICATION_KIND.RunFailed,
      params: {}
    })
    await emails.send({ userId: bob, template: EMAIL_TEMPLATE.Approval, params: {} })

    expect(sender.sent.map(({ subject, unsubscribeUrl }) => [subject, unsubscribeUrl])).toEqual([
      ['Quaerentor Flow: You are let in', undefined]
    ])
  })

  it('logs nothing of an email that a logging sender did not send, and no address or text anywhere', async () => {
    const { store, emails, out } = setUp(false)

    await emails.send({ userId: ann, template: NOTIFICATION_KIND.RunFailed, params: { botName: 'News' } })

    expect(store.kept).toEqual([])
    expect(out.info).toHaveBeenCalledWith({ template: 'run.failed' }, expect.any(String))
    expect(JSON.stringify(out.info.mock.calls)).not.toMatch(/example\.com|News/)
  })

  it('lets a failure of the sender go to the queue, which tries again, and logs nothing', async () => {
    const { store, emails, sender } = setUp()
    sender.send = () => Promise.reject(new PassingFailure('SES gave no answer: TimeoutError'))

    await expect(emails.send({ userId: bob, template: NOTIFICATION_KIND.RunFailed, params: {} })).rejects.toThrow(
      'SES gave no answer'
    )
    expect(store.kept).toEqual([])
  })

  it('throws nothing once the sender has taken the email, though the log of the emails fails: no second email goes out', async () => {
    const { store, emails, sender, out } = setUp()
    store.add = () => Promise.reject(new PassingFailure('the store is away'))

    await expect(
      emails.send({ userId: bob, template: NOTIFICATION_KIND.RunFailed, params: {} })
    ).resolves.toBeUndefined()

    expect(sender.sent).toHaveLength(1)
    expect(out.error).toHaveBeenCalledTimes(1)
    const calls: unknown = out.error.mock.calls
    expect(JSON.stringify(calls)).toContain('run.failed')
    expect(JSON.stringify(calls)).not.toContain('example.com')
  })

  it('hands the approval of a person on to the queue by their id alone', async () => {
    const queue = new InMemoryJobQueue()
    const sent = jest.spyOn(queue, 'send')

    await new QueuedApprovalNotice(queue).approved({ id: bob } as never)

    expect(sent).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'emails' }),
      { userId: bob, template: 'approval', params: {} },
      { id: `email-approval-${bob}`, retry: EMAIL_RETRY }
    )
  })
})

describe('the links that stop a group of emails', () => {
  const cipher = new SymmetricSecretCipher(randomBytes(32).toString('base64url'))
  const links = new UnsubscribeLinks(cipher, SITE)

  it('name the user and the group, and only the service can make one', () => {
    const token = links.tokenOf(ann, 'account')

    expect(links.read(token)).toEqual({ userId: ann, group: 'account' })
    expect(links.oneClickUrl(token)).toBe(`${SITE}/api/notifications/unsubscribe?token=${encodeURIComponent(token)}`)
    expect(links.pageUrl(token, 'uk')).toBe(`${SITE}/uk/unsubscribe?token=${encodeURIComponent(token)}`)
    const other = new UnsubscribeLinks(new SymmetricSecretCipher(randomBytes(32).toString('base64url')), SITE)
    expect(other.read(token)).toBeNull()
  })

  it('open for their own user alone: the id of another in front of the sealed group is refused', () => {
    const [, sealed] = [links.tokenOf(ann, 'account').split('.')[0], links.tokenOf(ann, 'account').slice(37)]

    expect(links.read(`${bob}.${sealed}`)).toBeNull()
    expect(links.read(changedRecord(links.tokenOf(ann, 'account')))).toBeNull()
  })

  it('refuse what is not a token', () => {
    for (const token of ['', 'abc', 'not-a-uuid.v1.aes256gcm.AAAA', ann, `${ann}.`, `${ann}.garbage`])
      expect(links.read(token)).toBeNull()
    // A value of this key made for another place, a group that is not one
    expect(
      links.read(
        `${ann}.${cipher.encrypt('nothing', { table: 'notification_unsubscribe', rowId: ann, field: 'email_group' })}`
      )
    ).toBeNull()
    expect(
      links.read(`${ann}.${cipher.encrypt('account', { table: 'sessions', rowId: ann, field: 'email_group' })}`)
    ).toBeNull()
  })
})

describe('the senders', () => {
  const none = { from: '', region: '', configurationSet: '', siteUrl: '' }
  const set = { from: 'news@example.com', region: 'eu-west-1', configurationSet: '', siteUrl: 'https://site.test' }

  it('only logs where Amazon SES is not set, and takes SES where it is', () => {
    expect(createEmailSender(none)).toBeInstanceOf(LoggedEmailSender)
    expect(createEmailSender({ ...none, siteUrl: 'https://site.test' })).toBeInstanceOf(LoggedEmailSender)
    expect(createEmailSender(set)).toBeInstanceOf(SesEmailSender)
    expect(createEmailSender({ ...set, configurationSet: 'events' })).toBeInstanceOf(SesEmailSender)
    expect(
      createEmailSender({ ...set, accessKeyId: 'AKIAEXAMPLE', secretAccessKey: 'not-a-real-secret' })
    ).toBeInstanceOf(SesEmailSender)
    expect(new LoggedEmailSender().delivers).toBe(false)
    return expect(new LoggedEmailSender().send()).resolves.toEqual({
      messageId: null
    })
  })

  it('refuses a part of the settings, naming the value and never showing one', () => {
    expect(() => createEmailSender({ ...set, region: '' })).toThrow('SES_REGION: needed with EMAIL_FROM')
    expect(() => createEmailSender({ ...set, from: '' })).toThrow('EMAIL_FROM: needed with SES_REGION')
    expect(() => createEmailSender({ ...set, siteUrl: '' })).toThrow('SITE_URL: needed with EMAIL_FROM')
    expect(() => createEmailSender({ ...none, configurationSet: 'events' })).toThrow(
      'SES_CONFIGURATION_SET: needed with EMAIL_FROM and SES_REGION'
    )
    expect(() => createEmailSender({ ...set, accessKeyId: 'AKIAEXAMPLE' })).toThrow(
      'SES_SECRET_ACCESS_KEY: needed with SES_ACCESS_KEY_ID'
    )
    expect(() => createEmailSender({ ...set, secretAccessKey: 'not-a-real-secret' })).toThrow(
      'SES_ACCESS_KEY_ID: needed with SES_SECRET_ACCESS_KEY'
    )
    expect(() => createEmailSender({ ...none, accessKeyId: 'AKIAEXAMPLE', secretAccessKey: 'x' })).toThrow(
      'SES_ACCESS_KEY_ID: needed with EMAIL_FROM and SES_REGION'
    )
    const refusal = (): string => {
      try {
        createEmailSender({ ...none, from: 'news@example.com', accessKeyId: 'AKIAEXAMPLE' })
      } catch (error) {
        return (error as Error).message
      }
      return ''
    }
    expect(refusal()).not.toBe('')
    expect(refusal()).not.toMatch(/AKIAEXAMPLE|news@example\.com/)
  })

  it('gives SES the email with the headers of a one-click unsubscribe, and answers with its id', async () => {
    const sent: SendEmailCommand[] = []
    const sender = new SesEmailSender(
      { send: (command) => (sent.push(command), Promise.resolve({ MessageId: 'ses-1', $metadata: {} })) },
      { from: 'news@example.com', configurationSet: 'events' }
    )

    const answer = await sender.send({
      to: 'ann@example.com',
      subject: 'S',
      text: 'T',
      html: '<p>T</p>',
      unsubscribeUrl: `${SITE}/u?token=1`
    })

    expect(answer).toEqual({ messageId: 'ses-1' })
    expect(sender.delivers).toBe(true)
    expect(sent[0]?.input).toMatchObject({
      FromEmailAddress: 'news@example.com',
      Destination: { ToAddresses: ['ann@example.com'] },
      ConfigurationSetName: 'events',
      Content: {
        Simple: {
          Subject: { Data: 'S' },
          Headers: [
            { Name: 'List-Unsubscribe', Value: `<${SITE}/u?token=1>` },
            { Name: 'List-Unsubscribe-Post', Value: 'List-Unsubscribe=One-Click' }
          ]
        }
      }
    })
  })

  const refusalOf = async (error: unknown): Promise<Error> => {
    // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- a failure of any kind is thrown at the sender
    const sender = new SesEmailSender({ send: () => Promise.reject(error) }, { from: 'n@e.c', configurationSet: '' })
    return (await sender
      .send({ to: 'ann@example.com', subject: 's', text: 't', html: 'h' })
      .catch((failure: unknown) => failure)) as Error
  }
  const serviceFailure = (name: string, httpStatusCode: number): Error =>
    Object.assign(new Error('Identity ann@example.com is not verified'), { name, $metadata: { httpStatusCode } })

  it.each([
    ['too many requests', 'TooManyRequestsException', 429, 'SES refused an email: TooManyRequestsException 429'],
    ['an error of its side', 'InternalFailure', 500, 'SES refused an email: InternalFailure 500'],
    ['an unavailable service', 'ServiceUnavailable', 503, 'SES refused an email: ServiceUnavailable 503'],
    [
      'a throttling named with a client status',
      'ThrottlingException',
      400,
      'SES refused an email: ThrottlingException 400'
    ]
  ])('tells %s from SES as a failure that passes, with no word of its own', async (_kind, name, status, reason) => {
    const failure = await refusalOf(serviceFailure(name, status))

    expect(failure).toBeInstanceOf(PassingFailure)
    expect(failure.message).toBe(reason)
    expect(failure.message).not.toContain('example.com')
    expect(failure.cause).toBeUndefined()
  })

  it.each([
    ['a refused message', 'MessageRejected', 400],
    ['an unverified domain', 'MailFromDomainNotVerifiedException', 400],
    ['a key without the right', 'AccessDeniedException', 403],
    ['a wrong key', 'UnrecognizedClientException', 403],
    ['a sending that is paused', 'SendingPausedException', 400],
    ['a refused address', 'BadRequestException', 400]
  ])('tells %s as a failure that lasts, which ends the job, with no word of SES', async (_kind, name, status) => {
    const failure = await refusalOf(serviceFailure(name, status))

    expect(failure).not.toBeInstanceOf(PassingFailure)
    expect(failure.message).toBe(`SES refused an email: ${name} ${String(status)}`)
    expect(failure.message).not.toContain('example.com')
    expect(failure.cause).toBeUndefined()
  })

  it('tells no answer from SES as a failure that passes, with the code of the network and no word of its own', async () => {
    const timedOut = Object.assign(new Error('connect to email.eu-west-1.amazonaws.com for ann@example.com'), {
      name: 'TimeoutError'
    })
    const reset = Object.assign(new Error('read ECONNRESET ann@example.com'), { code: 'ECONNRESET' })

    const first = await refusalOf(timedOut)
    const second = await refusalOf(reset)
    const third = await refusalOf('a text that is no error')

    expect(first).toBeInstanceOf(PassingFailure)
    expect(first.message).toBe('SES gave no answer: TimeoutError')
    expect(second).toBeInstanceOf(PassingFailure)
    expect(second.message).toBe('SES gave no answer: ECONNRESET')
    expect(third).toBeInstanceOf(PassingFailure)
    expect(third.message).toBe('SES gave no answer: unknown')
    for (const failure of [first, second, third]) expect(failure.message).not.toMatch(/example\.com|amazonaws/)
  })

  it('names a failure of SES with no name as an error, and shows no name that is not a plain one', async () => {
    const unnamed = await refusalOf(
      Object.assign(new Error('x'), { name: 'bad name ann@example.com', $metadata: { httpStatusCode: 400 } })
    )

    expect(unnamed).not.toBeInstanceOf(PassingFailure)
    expect(unnamed.message).toBe('SES refused an email: an error 400')
  })

  it('sends with no headers and no configuration set when there are none', async () => {
    const sent: SendEmailCommand[] = []
    const sender = new SesEmailSender(
      { send: (command) => (sent.push(command), Promise.resolve({ $metadata: {} })) },
      { from: 'n@e.c', configurationSet: '' }
    )

    await expect(sender.send({ to: 'a@b.c', subject: 's', text: 't', html: 'h' })).resolves.toEqual({ messageId: null })

    expect(sent[0]?.input.ConfigurationSetName).toBeUndefined()
    expect(sent[0]?.input.Content?.Simple?.Headers).toBeUndefined()
  })
})

describe('what SES tells of the emails', () => {
  const sns = (message: unknown, type = 'Notification'): string =>
    JSON.stringify({ Type: type, Message: JSON.stringify(message) })

  /** The check of the message is the verifier's (sns-messages.test.ts): here it takes a type and a subscription address from the post. */
  const verifier: SnsVerifier = {
    verify: (raw) => {
      const message = raw as { Type?: string; Message?: unknown }
      return Promise.resolve(
        message.Type === 'Forged'
          ? { ok: false, reason: 'signature' }
          : { ok: true, message: { ...message, Message: message.Message ?? '' } as SnsMessage }
      )
    }
  }

  async function sentEmail(): Promise<
    ReturnType<typeof setUp> & { events: EmailEvents; confirmed: string[]; out: Spy }
  > {
    const setUpped = setUp()
    await setUpped.emails.send({ userId: bob, template: NOTIFICATION_KIND.RunFailed, params: {} })
    const confirmed: string[] = []
    const out = spyLogger()
    const events = new EmailEvents(
      setUpped.log,
      setUpped.controls.counts,
      setUpped.controls.switches,
      verifier,
      (url) => (confirmed.push(url), Promise.resolve()),
      out.logger
    )
    return { ...setUpped, events, confirmed, out }
  }

  it('records a bounce and a complaint of an email, and a delivery that comes before them', async () => {
    const { events, store } = await sentEmail()

    await events.take(sns({ eventType: 'Delivery', mail: { messageId: 'm1' } }))
    expect(store.kept[0]?.status).toBe(EMAIL_STATUS.Delivered)
    await events.take(
      sns({
        eventType: 'Bounce',
        mail: { messageId: 'm1' },
        bounce: { bounceType: 'Permanent', bounceSubType: 'General' }
      })
    )
    expect(store.kept[0]).toMatchObject({ status: 'bounced', detail: 'Permanent General' })
    await events.take(
      sns({ notificationType: 'Complaint', mail: { messageId: 'm1' }, complaint: { complaintFeedbackType: 'abuse' } })
    )
    expect(store.kept[0]).toMatchObject({ status: 'complained', detail: 'abuse' })
    await events.take(sns({ eventType: 'Delivery', mail: { messageId: 'm1' } }))
    expect(store.kept[0]?.status).toBe('complained')
  })

  it('takes and ignores what is no event of a known email, and warns of one it does not know', async () => {
    const { events, store, out } = await sentEmail()

    for (const body of [
      sns('plain text'),
      sns({ eventType: 'Open', mail: { messageId: 'm1' } }),
      sns({ eventType: 'Bounce' }),
      JSON.stringify({ Type: 'UnsubscribeConfirmation' })
    ])
      await expect(events.take(body)).resolves.toBe(true)
    await expect(events.take(sns({ eventType: 'Bounce', mail: { messageId: 'unknown' } }))).resolves.toBe(true)

    expect(store.kept[0]?.status).toBe('sent')
    expect(out.warn).toHaveBeenCalledTimes(1)
  })

  it('refuses what is not a message that passed the check, and logs the reason alone', async () => {
    const { events, store, confirmed, out } = await sentEmail()
    const delivery = { eventType: 'Delivery', mail: { messageId: 'm1' } }

    for (const body of [
      'not json',
      JSON.stringify({ Type: 'Forged', Message: JSON.stringify(delivery), Secret: 'content' }),
      JSON.stringify({ Type: 'SubscriptionConfirmation' })
    ])
      await expect(events.take(body)).resolves.toBe(false)

    expect(store.kept[0]?.status).toBe('sent')
    expect(confirmed).toEqual([])
    expect(out.warn.mock.calls.map(([fields]) => fields)).toEqual([
      { reason: 'not-json' },
      { reason: 'signature' },
      { reason: 'subscribe-url' }
    ])
  })

  it('confirms a subscription at the address of SNS alone', async () => {
    const { events, confirmed } = await sentEmail()
    const subscription = (url: string): string =>
      JSON.stringify({ Type: 'SubscriptionConfirmation', SubscribeURL: url })

    await events.take(subscription('https://sns.eu-west-1.amazonaws.com/?Action=ConfirmSubscription&Token=1'))
    await events.take(subscription('https://evil.example/?Action=ConfirmSubscription'))
    await events.take(subscription('http://sns.eu-west-1.amazonaws.com/'))
    await events.take(subscription('https://sns.eu-west-1.amazonaws.com.evil.example/'))
    await events.take(subscription('https://sns.s3.amazonaws.com/'))

    expect(confirmed).toEqual(['https://sns.eu-west-1.amazonaws.com/?Action=ConfirmSubscription&Token=1'])
  })
})

describe('the log of the emails', () => {
  it('lists the newest first, a page at a time, by a status, with no address and no text', async () => {
    const store = new MemoryEmailLog()
    let minute = 0
    const log = new EmailLog(
      store,
      { now: () => new Date(Date.UTC(2026, 11, 21, 10, minute++)) },
      () => `00000000-0000-4000-8000-${String(minute).padStart(12, '0')}`
    )
    for (let i = 0; i < 51; i += 1) await log.record(ann, 'run.failed', `m${String(i)}`)
    await log.settle('m0', 'bounced', 'Permanent General')

    const first = await log.search(undefined)
    expect(first.entries).toHaveLength(50)
    expect(first.entries[0]).toMatchObject({ template: 'run.failed', status: 'sent', userId: ann })
    const rest = await log.search(undefined, first.next ?? undefined)
    expect(rest.entries).toHaveLength(1)
    expect(rest.next).toBeNull()
    expect((await log.search('bounced')).entries.map(({ detail }) => detail)).toEqual(['Permanent General'])
    expect(JSON.stringify(first)).not.toContain('@')
  })
})

describe('the parts of the emails over a store', () => {
  it('are made of what the process has: the log, the links, the sender and the events', () => {
    const database = {} as never
    const clock = { now: () => new Date() }
    const log = createEmailLog(database, clock)
    const links = createUnsubscribeLinks(
      { cipher: new SymmetricSecretCipher(randomBytes(32).toString('base64url')) },
      SITE
    )
    const out = spyLogger().logger
    const switches = createEmailSwitches(database, clock)
    const counts = createEmailCounts(
      database,
      switches,
      { tellAdmins: () => Promise.resolve() },
      clock,
      out,
      new RecordingSender()
    )

    expect(log).toBeInstanceOf(EmailLog)
    expect(links.read(links.tokenOf(ann, 'account'))).toEqual({ userId: ann, group: 'account' })
    expect(
      createNotificationEmails(
        database,
        new RecordingSender(),
        log,
        links,
        { whoWants: (ids) => Promise.resolve(ids) },
        switches,
        counts,
        SITE,
        out
      )
    ).toBeInstanceOf(NotificationEmails)
    expect(
      createEmailEvents(log, counts, switches, out, 'arn:aws:sns:eu-central-1:123456789012:events', clock)
    ).toBeInstanceOf(EmailEvents)
  })

  it('make the choices know whether the service sends emails', async () => {
    const database = {
      notificationChoice: { findMany: () => Promise.resolve([]) },
      emailSettings: { findUnique: () => Promise.resolve(null) },
      role: { findMany: () => Promise.resolve([]) }
    } as never
    const clock = { now: () => new Date() }

    expect(
      (await createNotificationChoices(database, clock, new RecordingSender(true)).settingsOf(ann)).emailsSent
    ).toBe(true)
    expect(
      (await createNotificationChoices(database, clock, new RecordingSender(false)).settingsOf(ann)).emailsSent
    ).toBe(false)
    expect((await createNotificationChoices(database, clock).settingsOf(ann)).emailsSent).toBe(false)
  })

  it('hand the email of a notification to the queue of the emails, once for the same event of a person', async () => {
    const queue = new InMemoryJobQueue()
    const sent = jest.spyOn(queue, 'send')
    const database = {
      notification: { createManyAndReturn: () => Promise.resolve([]) },
      notificationChoice: { findMany: () => Promise.resolve([]) }
    } as never
    const notifications = createNotifications(database, { now: () => new Date() }, spyLogger().logger, queue)

    await notifications.tell(ann, {
      kind: NOTIFICATION_KIND.RunFailed,
      params: { botName: 'News' },
      key: 'run.failed:r1'
    })

    expect(sent).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'emails' }),
      { userId: ann, template: 'run.failed', params: { botName: 'News' } },
      { id: `email-${ann}-run.failed-r1`, retry: EMAIL_RETRY }
    )
  })
})

describe('the notification that a post waits for review (task 24.3)', () => {
  const waits = {
    template: NOTIFICATION_KIND.PostAwaitsReview,
    params: { botName: 'Energy', botId: 'b1', runId: 'r1', until: '2026-12-23T10:00:00.000Z', waitHours: '24' },
    siteUrl: SITE
  } as const

  it('says that the post waits 24 hours and opens the page of the post, in both languages, with no text of the post', () => {
    const en = renderEmail({ ...waits, language: 'en' })
    const uk = renderEmail({ ...waits, language: 'uk' })

    expect(en.subject).toBe('Quaerentor Flow: A post waits for your review')
    expect(en.text).toContain('Energy')
    expect(en.text).toContain('waits for 24 hours')
    expect(en.text).toContain(`Open the post: ${SITE}/en/app/bots/b1/runs/r1`)
    expect(uk.subject).toBe('Quaerentor Flow: Допис чекає на вашу перевірку')
    expect(uk.text).toContain(`Відкрити допис: ${SITE}/uk/app/bots/b1/runs/r1`)
    const ru = renderEmail({ ...waits, language: 'ru' })
    expect(ru.subject).toBe('Quaerentor Flow: Пост ждёт вашей проверки')
    expect(ru.text).toContain('Пост ждёт 24 ч.')
    expect(ru.text).toContain(`Открыть пост: ${SITE}/ru/app/bots/b1/runs/r1`)
  })

  it('says how many hours the post waits, that one with no expiry has no end, and that a reminder is one: in both languages (task 24.4)', () => {
    const three = renderEmail({ ...waits, params: { ...waits.params, waitHours: '3' }, language: 'en' })
    const noEnd = renderEmail({ ...waits, params: { botName: 'Energy', botId: 'b1', runId: 'r1' }, language: 'en' })
    const reminder = renderEmail({ ...waits, params: { ...waits.params, reminder: 'true' }, language: 'en' })
    const ukReminder = renderEmail({ ...waits, params: { ...waits.params, reminder: 'true' }, language: 'uk' })

    expect(three.text).toContain('waits for 3 hours')
    expect(noEnd.text).toContain('waits until you publish or discard it')
    expect(reminder.subject).toBe('Quaerentor Flow: A post still waits for your review')
    expect(reminder.text).toContain('still waits for your review')
    expect(reminder.text).toContain(`Open the post: ${SITE}/en/app/bots/b1/runs/r1`)
    expect(ukReminder.subject).toBe('Quaerentor Flow: Допис усе ще чекає на вашу перевірку')
    const ruReminder = renderEmail({ ...waits, params: { ...waits.params, reminder: 'true' }, language: 'ru' })
    expect(ruReminder.subject).toBe('Quaerentor Flow: Пост всё ещё ждёт вашей проверки')
  })

  it('opens the cabinet when the event names no run', () => {
    const email = renderEmail({ ...waits, params: { botName: 'Energy' }, language: 'en' })

    expect(email.text).toContain(`Open the service: ${SITE}/en/app`)
  })

  it('is handed to the queue of the emails and to the queue of the private chat, once for the same event of a person', async () => {
    const queue = new InMemoryJobQueue()
    const sent = jest.spyOn(queue, 'send')
    const database = {
      notification: { createManyAndReturn: () => Promise.resolve([]) },
      notificationChoice: { findMany: () => Promise.resolve([]) }
    } as never
    const notifications = createNotifications(database, { now: () => new Date() }, spyLogger().logger, queue)

    await notifications.tell(ann, {
      kind: NOTIFICATION_KIND.PostAwaitsReview,
      params: waits.params,
      key: 'post.awaits_review:r1'
    })

    expect(sent).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'emails' }),
      { userId: ann, template: 'post.awaits_review', params: waits.params },
      { id: `email-${ann}-post.awaits_review-r1`, retry: EMAIL_RETRY }
    )
    expect(sent).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'chat-notices' }),
      { userId: ann, kind: 'post.awaits_review', params: waits.params },
      { id: `chat-${ann}-post.awaits_review-r1`, retry: { attempts: 4, backoffMs: 5000 } }
    )
  })

  it('is the one kind that the private chat carries as it happens, with a switch of its own there', async () => {
    const { isCarriedByTelegram, isToldInChat } = await import('@quaerentor/kernel')

    expect(Object.values(NOTIFICATION_KIND).filter(isToldInChat)).toEqual([NOTIFICATION_KIND.PostAwaitsReview])
    expect(isCarriedByTelegram(NOTIFICATION_KIND.PostAwaitsReview)).toBe(true)
  })
})

describe('the confirmation of a subscription of SNS', () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('asks the address, without following where it sends the request on, and fails when it is refused', async () => {
    const fetched = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('ok'))
      .mockResolvedValueOnce(new Response('no', { status: 403 }))

    await expect(confirmSubscription('https://sns.eu-west-1.amazonaws.com/?Token=1')).resolves.toBeUndefined()
    await expect(confirmSubscription('https://sns.eu-west-1.amazonaws.com/?Token=2')).rejects.toThrow('403')

    expect(fetched).toHaveBeenCalledWith(
      'https://sns.eu-west-1.amazonaws.com/?Token=1',
      expect.objectContaining({ redirect: 'error' })
    )
  })

  it('lets a failure of the cipher that is not a refusal go, and refuses a refusal', () => {
    const broken = new UnsubscribeLinks(
      {
        encrypt: () => 'x',
        decrypt: () => {
          throw new TypeError('the key is gone')
        }
      },
      SITE
    )
    const refusing = new UnsubscribeLinks(
      {
        encrypt: () => 'x',
        decrypt: () => {
          throw new SecretRefused('no')
        }
      },
      SITE
    )

    expect(() => broken.read(`${ann}.sealed`)).toThrow('the key is gone')
    expect(refusing.read(`${ann}.sealed`)).toBeNull()
  })
})
