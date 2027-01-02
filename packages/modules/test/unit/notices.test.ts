import { jest } from '@jest/globals'
import { AUDIT_ACTION, PERMISSION, setPreviewLanguages } from '@quaerentor/contracts'
import { type Logger, NOTIFICATION_KIND } from '@quaerentor/kernel'
import { auditedOf } from '../../src/access/interfaces/audited.js'
import { requiredOf } from '../../src/access/interfaces/permitted.guard.js'
import { renderEmail } from '../../src/notifications/application/email-render.js'
import { NotificationChoices } from '../../src/notifications/application/notification-choices.js'
import { NOTICE_PAGE_SIZE, Notices, noticeKeyOf } from '../../src/notifications/application/notices.js'
import { Notifications } from '../../src/notifications/application/notifications.js'
import { NoticesController } from '../../src/notifications/interfaces/notices.controller.js'
import { MemoryNoticeAudience } from '../support/notifications/memory-notice-audience.js'
import { MemoryChoices, MemoryMail, MemoryNotifications } from '../support/notifications/memory-notifications.js'

const NOTICE = '00000000-0000-4000-8000-00000000000a'
const TEXT = { uk: 'Завтра технічні роботи', en: 'Maintenance tomorrow' }

/** A handler of the controller, as the guards and the log see it. */
const handlerOf = (name: 'send' | 'audience'): object => Reflect.get(NoticesController.prototype, name)

const idOf = (number: number): string => `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`

function setUp(accounts: number): {
  notices: Notices
  controller: NoticesController
  repository: MemoryNotifications
  choices: MemoryChoices
  mail: MemoryMail
} {
  const repository = new MemoryNotifications()
  const choices = new MemoryChoices()
  const mail = new MemoryMail()
  const log: Logger = { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() }
  let made = 0
  const notifications = new Notifications(
    repository,
    () => Promise.resolve([]),
    new NotificationChoices(choices, () => Promise.resolve(false), false).whoWants,
    () => Promise.resolve(),
    () => Promise.resolve(),
    mail.out,
    () => Promise.resolve(),
    { now: () => new Date(Date.UTC(2026, 11, 21, 10)) },
    () => `10000000-0000-4000-8000-${String(++made).padStart(12, '0')}`,
    log
  )
  const notices = new Notices(
    new MemoryNoticeAudience(Array.from({ length: accounts }, (_, index) => idOf(index + 1))),
    notifications
  )
  return { notices, controller: new NoticesController(notices), repository, choices, mail }
}

describe('the notice to every user', () => {
  it('reaches every account once, over the pages of the store, with the text of both languages', async () => {
    const accounts = NOTICE_PAGE_SIZE * 2 + 5
    const { notices, repository, mail } = setUp(accounts)

    await expect(notices.send(NOTICE, TEXT)).resolves.toBe(accounts)

    expect(repository.kept).toHaveLength(accounts)
    expect(new Set(repository.kept.map(({ userId }) => userId)).size).toBe(accounts)
    expect(repository.kept[0]).toMatchObject({
      kind: NOTIFICATION_KIND.AdminNotice,
      params: TEXT,
      key: noticeKeyOf(NOTICE),
      readAt: null
    })
    expect(mail.sent).toHaveLength(accounts)
  })

  it('keeps the Russian text when an admin wrote it, and none when not (I-91)', async () => {
    const { notices, repository } = setUp(1)

    await notices.send(NOTICE, { ...TEXT, ru: 'Завтра технические работы' })
    await notices.send('00000000-0000-4000-8000-00000000000b', TEXT)

    expect(repository.kept[0]?.params).toEqual({ ...TEXT, ru: 'Завтра технические работы' })
    expect(repository.kept[1]?.params).toEqual(TEXT)
  })

  it('keeps each language that an admin wrote and none of the others, so that nobody reads an empty text (26.5)', async () => {
    const { notices, repository } = setUp(1)

    await notices.send(NOTICE, { ...TEXT, fr: 'Maintenance demain', de: '', pl: undefined })

    expect(repository.kept[0]?.params).toEqual({ ...TEXT, fr: 'Maintenance demain' })
  })

  it('reaches no one twice when the same notice is sent again, and a new notice reaches all again', async () => {
    const { notices, repository } = setUp(3)

    await notices.send(NOTICE, TEXT)
    await notices.send(NOTICE, TEXT)
    expect(repository.kept).toHaveLength(3)

    await notices.send('00000000-0000-4000-8000-00000000000b', TEXT)
    expect(repository.kept).toHaveLength(6)
  })

  it('hands the box "Also by email" of the form to the email of each account, and none when the form had none (I-253)', async () => {
    const { notices, mail } = setUp(2)

    await notices.send(NOTICE, TEXT)
    await notices.send('00000000-0000-4000-8000-00000000000b', TEXT, true)
    await notices.send('00000000-0000-4000-8000-00000000000c', TEXT, false)

    expect(mail.sent.map(({ email }) => email)).toEqual([undefined, undefined, true, true, false, false])
  })

  it('sends to a service with no account, and counts the people it reaches now', async () => {
    const { notices, repository } = setUp(0)

    await expect(notices.send(NOTICE, TEXT)).resolves.toBe(0)
    await expect(notices.reach()).resolves.toBe(0)
    expect(repository.kept).toEqual([])
    await expect(setUp(7).notices.reach()).resolves.toBe(7)
  })

  it('follows what each person chose: the website, the email, and a whole group', async () => {
    const { notices, repository, choices } = setUp(3)
    await choices.chooseEvent(idOf(1), 'app', NOTIFICATION_KIND.AdminNotice, false)
    await choices.chooseGroup(idOf(2), 'app', 'service', [NOTIFICATION_KIND.AdminNotice], false)

    await notices.send(NOTICE, TEXT)

    // Those who switched it off for the website are not told in it; the email is chosen apart, and is checked again when it is sent
    expect(repository.kept.map(({ userId }) => userId)).toEqual([idOf(3)])
  })

  it('needs the permission to send, and is written to the audit log with its words and its count', () => {
    const handler = handlerOf('send')
    const audit = auditedOf(handler)

    expect(audit?.action).toBe(AUDIT_ACTION.NoticeSend)
    expect(audit?.of({ params: {}, body: {}, answer: { users: 4 }, note: { id: NOTICE, ...TEXT } })).toEqual({
      type: 'notice',
      id: NOTICE,
      change: { ...TEXT, users: 4 }
    })
    expect(audit?.of({ params: {}, body: {}, answer: { users: 4 }, note: {} })).toMatchObject({ id: null })
    for (const method of ['send', 'audience'] as const)
      expect(requiredOf(NoticesController, handlerOf(method))).toEqual([PERMISSION.NoticesSend])
  })

  it('keeps the box in the line of the audit log, and hands it on to the notice (I-253)', async () => {
    const { controller, mail } = setUp(1)
    const note = jest.fn()

    await controller.send({ id: NOTICE, ...TEXT, alsoByEmail: true }, note)

    expect(note).toHaveBeenCalledWith({ id: NOTICE, ...TEXT, alsoByEmail: true })
    expect(mail.sent.map(({ email }) => email)).toEqual([true])
  })

  it('answers the preview with the people it reaches and the send with the people it was handed to', async () => {
    const { controller } = setUp(4)

    await expect(controller.audience()).resolves.toEqual({ users: 4 })
    await expect(controller.send({ id: NOTICE, ...TEXT }, () => undefined)).resolves.toEqual({ users: 4 })
  })
})

describe('the email of a notice', () => {
  const render = (language: string): ReturnType<typeof renderEmail> =>
    renderEmail({
      template: NOTIFICATION_KIND.AdminNotice,
      params: { ...TEXT, 'bad<': '<b>' },
      language,
      siteUrl: 'https://flow.example'
    })

  it('says the text of the language of the person under the title, and nothing of the other language', () => {
    expect(render('uk').text.split('\n').slice(0, 2)).toEqual(['Повідомлення від сервісу', TEXT.uk])
    expect(render('en').text.split('\n').slice(0, 2)).toEqual(['A notice from the service', TEXT.en])
    expect(render('en').text).not.toContain(TEXT.uk)
  })

  it('says the Russian text of a notice when it has one, and the Ukrainian one when it has none', () => {
    const ru = (params: Record<string, string>): string[] =>
      renderEmail({ template: NOTIFICATION_KIND.AdminNotice, params, language: 'ru', siteUrl: 'https://flow.example' })
        .text.split('\n')
        .slice(0, 2)

    expect(ru({ ...TEXT, ru: 'Завтра технические работы' })).toEqual([
      'Уведомление от сервиса',
      'Завтра технические работы'
    ])
    expect(ru(TEXT)).toEqual(['Уведомление от сервиса', TEXT.uk])
  })

  describe('in a language that is in preview (26.5)', () => {
    beforeEach(() => {
      setPreviewLanguages(true)
    })
    afterEach(() => {
      setPreviewLanguages(false)
    })

    const line = (language: 'fr' | 'de' | 'pl', params: Record<string, string>): string =>
      renderEmail({
        template: NOTIFICATION_KIND.AdminNotice,
        params,
        language,
        siteUrl: 'https://flow.example'
      }).text.split('\n')[1] ?? ''

    it('says the text of a new language when it has one, and the English one, then the Ukrainian, when it has none', () => {
      expect(line('fr', { ...TEXT, fr: 'Maintenance demain' })).toBe('Maintenance demain')
      expect(line('de', TEXT)).toBe(TEXT.en)
      expect(line('pl', { uk: TEXT.uk, en: '', pl: '' })).toBe(TEXT.uk)
    })
  })

  it('keeps the text of an admin from becoming markup', () => {
    const { html } = renderEmail({
      template: NOTIFICATION_KIND.AdminNotice,
      params: { uk: '<script>x</script>', en: '<script>x</script>' },
      language: 'en',
      siteUrl: 'https://flow.example'
    })

    expect(html).not.toContain('<script>')
    expect(html).toContain('&#60;script&#62;')
  })
})
