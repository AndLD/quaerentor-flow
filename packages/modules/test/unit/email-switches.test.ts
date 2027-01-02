import { randomBytes } from 'node:crypto'
import { jest } from '@jest/globals'
import { EMAIL_STATUS, EMAIL_TEMPLATE, emailKindGroupOf, OTHER_EMAIL_KIND } from '@quaerentor/contracts'
import { type Clock, type Logger, NOTIFICATION_KIND } from '@quaerentor/kernel'
import { EmailEvents } from '../../src/notifications/application/email-events.js'
import { EmailLog } from '../../src/notifications/application/email-log.js'
import { TITLES } from '../../src/notifications/application/email-titles.js'
import { NotificationChoices } from '../../src/notifications/application/notification-choices.js'
import { NotificationEmails } from '../../src/notifications/application/notification-emails.js'
import type { SnsMessage, SnsVerifier } from '../../src/notifications/application/sns-messages.js'
import { UnsubscribeLinks } from '../../src/notifications/application/unsubscribe-links.js'
import { SymmetricSecretCipher } from '../../src/secrets/symmetric-secret-cipher.js'
import { MemoryChoices } from '../support/notifications/memory-notifications.js'
import {
  type EmailControls,
  emailControls,
  MemoryEmailLog,
  MemoryRecipients,
  RecordingSender
} from '../support/notifications/memory-emails.js'

const ann = '00000000-0000-4000-8000-0000000000a1'
const K = NOTIFICATION_KIND

const warned = jest.fn()
const failed = jest.fn()
const silent: Logger = { debug: jest.fn(), info: jest.fn(), warn: warned, error: failed }

interface Harness {
  readonly clock: Clock
  readonly sender: RecordingSender
  readonly store: MemoryEmailLog
  readonly log: EmailLog
  readonly choices: NotificationChoices
  readonly controls: EmailControls
  readonly emails: NotificationEmails
  readonly at: (later: Date) => void
}

function setUp(start = new Date('2027-01-10T10:00:00Z'), delivers = true): Harness {
  const state = { now: start }
  const clock = { now: () => state.now }
  const sender = new RecordingSender(delivers)
  const store = new MemoryEmailLog()
  const log = new EmailLog(store, clock, () => randomBytes(8).toString('hex'))
  const choices = new NotificationChoices(new MemoryChoices(), () => Promise.resolve(false), true)
  const controls = emailControls(silent, clock)
  const emails = new NotificationEmails(
    new MemoryRecipients({ [ann]: { email: 'ann@example.com', language: 'en' } }),
    sender,
    log,
    new UnsubscribeLinks(new SymmetricSecretCipher(randomBytes(32).toString('base64url')), 'https://news.example'),
    choices.whoWants,
    controls.switches,
    controls.counts,
    'https://news.example',
    silent
  )
  return { clock, sender, store, log, choices, controls, emails, at: (later: Date): void => void (state.now = later) }
}

const send = (emails: NotificationEmails, template: EmailTemplate, byEmail?: boolean): Promise<void> =>
  emails.send({ userId: ann, template, params: {}, ...(byEmail !== undefined && { byEmail }) })
type EmailTemplate = Parameters<NotificationEmails['send']>[0]['template']

describe('the emails that the admins switch on and off (I-253)', () => {
  it('sends at first the emails to one person and none to every user, and always sends what is always sent', async () => {
    const { emails, sender } = setUp()

    await send(emails, K.RunFailed)
    await send(emails, K.AdminNotice)
    await send(emails, K.MaintenanceAnnounced)
    await send(emails, K.TermsChanged)
    await send(emails, K.PasswordChanged)
    await send(emails, EMAIL_TEMPLATE.Approval)

    expect(sender.sent).toHaveLength(3)
  })

  it('sends the emails to every user once that switch is on, and stops those to one person once that one is off', async () => {
    const { emails, sender, controls } = setUp()
    await controls.switches.set('everyone', true)
    await controls.switches.set('one', false)

    await send(emails, K.AdminNotice)
    await send(emails, K.MaintenanceStarted)
    await send(emails, K.RunFailed)
    await send(emails, K.BotPaused)

    expect(sender.sent).toHaveLength(2)
  })

  it('sends what is always sent with both switches off, and never what a group that is off holds, whatever a person chose', async () => {
    const { emails, sender, controls, choices } = setUp()
    await controls.switches.set('one', false)
    await choices.choose(ann, { scope: 'event', kind: K.RunFailed, channel: 'email', enabled: true })
    await choices.choose(ann, { scope: 'group', group: 'service', channel: 'email', enabled: true })

    for (const kind of [
      K.NewDeviceSignIn,
      K.SignedOutEverywhere,
      K.AccountBlocked,
      K.DeletionScheduled,
      K.PaymentFailed
    ])
      await send(emails, kind)
    await send(emails, EMAIL_TEMPLATE.Approval)
    await send(emails, K.RunFailed)
    await send(emails, K.AdminNotice)

    expect(sender.sent).toHaveLength(6)
  })

  it('still follows a person who switched an email off, with its group on, and one who cannot switch it off', async () => {
    const { emails, sender, controls, choices } = setUp()
    await controls.switches.set('everyone', true)
    await choices.choose(ann, { scope: 'event', kind: K.AdminNotice, channel: 'email', enabled: false })
    await choices.choose(ann, { scope: 'event', kind: K.RunFailed, channel: 'email', enabled: false })

    await send(emails, K.AdminNotice)
    await send(emails, K.RunFailed)
    // A planned maintenance cannot be switched off by a person
    await send(emails, K.MaintenanceAnnounced)

    expect(sender.sent).toHaveLength(1)
  })

  it('lets one sending choose for itself: the box sends it with the group off, and clears it with the group on', async () => {
    const { emails, sender, controls } = setUp()

    await send(emails, K.MaintenanceAnnounced, true)
    expect(sender.sent).toHaveLength(1)

    await controls.switches.set('everyone', true)
    await send(emails, K.MaintenanceEnded, false)
    await send(emails, K.MaintenanceCancelled)
    expect(sender.sent).toHaveLength(2)
  })

  it('takes the box of a sending for the emails to every user alone: it opens no group of one person, and never stops what is always sent', async () => {
    const { emails, sender, controls } = setUp()
    await controls.switches.set('one', false)

    await send(emails, K.RunFailed, true)
    expect(sender.sent).toHaveLength(0)
    await send(emails, K.PasswordChanged, false)
    await send(emails, EMAIL_TEMPLATE.Approval, false)
    expect(sender.sent).toHaveLength(2)
  })

  it('tells the settings of a person which emails an admin stopped', async () => {
    const { controls } = setUp()

    expect([...(await controls.switches.offKinds())].includes(K.AdminNotice)).toBe(true)
    expect([...(await controls.switches.offKinds())].includes(K.RunFailed)).toBe(false)
    await controls.switches.set('one', false)
    const off = await controls.switches.offKinds()
    expect(off.has(K.RunFailed)).toBe(true)
    expect(off.has(K.PasswordChanged)).toBe(false)
    expect(off.has(K.AccountBlocked)).toBe(false)
  })

  it('treats an email of a name it does not know as one to one person', async () => {
    const { controls } = setUp()

    expect(await controls.switches.allows('a.kind_of_the_future')).toBe(true)
    await controls.switches.set('one', false)
    expect(await controls.switches.allows('a.kind_of_the_future')).toBe(false)
  })

  it('keeps the price to four decimals and the other settings as they were when one is changed', async () => {
    const { controls } = setUp()

    expect(await controls.switches.setSettings({ pricePer1000: 0.0875 })).toEqual({
      pricePer1000: 0.0875,
      warnAt: 3000,
      codesBySes: false
    })
    expect(await controls.switches.setSettings({ warnAt: 5, codesBySes: true })).toEqual({
      pricePer1000: 0.0875,
      warnAt: 5,
      codesBySes: true
    })
  })
})

describe('the count of the emails (I-253)', () => {
  it('counts each email the provider took, by day and kind, and no email that was not sent', async () => {
    const { emails, controls, sender } = setUp()

    await send(emails, K.RunFailed)
    await send(emails, K.RunFailed)
    await send(emails, K.PasswordChanged)
    await controls.switches.set('one', false)
    await send(emails, K.RunFailed)

    expect(controls.countStore.rows).toEqual([
      { day: '2027-01-10', provider: 'ses', kind: 'run.failed', sent: 2, bounced: 0, complained: 0 },
      { day: '2027-01-10', provider: 'ses', kind: 'security.password_changed', sent: 1, bounced: 0, complained: 0 }
    ])
    expect(sender.sent).toHaveLength(3)
  })

  it('does not count a try that the provider refused, nor an email that was only logged', async () => {
    const refused = setUp()
    jest.spyOn(refused.sender, 'send').mockRejectedValueOnce(new Error('refused'))
    await expect(send(refused.emails, K.RunFailed)).rejects.toThrow('refused')
    expect(refused.controls.countStore.rows).toEqual([])

    const logged = setUp(undefined, false)
    await send(logged.emails, K.RunFailed)
    expect(logged.controls.countStore.rows).toEqual([])
  })

  it('counts an email that the provider took though the log did not keep it', async () => {
    const { emails, store, controls } = setUp()
    jest.spyOn(store, 'add').mockRejectedValueOnce(new Error('the log is down'))

    await send(emails, K.RunFailed)

    expect(controls.countStore.rows[0]).toMatchObject({ kind: 'run.failed', sent: 1 })
  })

  it('reports the months newest first, each provider apart, with the cost by the price set now', async () => {
    const { controls } = setUp(new Date('2027-01-31T23:00:00Z'))
    const { countStore } = controls
    await countStore.add('2026-12-31', 'ses', 'run.failed', { sent: 1000 })
    await countStore.add('2027-01-01', 'ses', 'run.failed', { sent: 2000, bounced: 20, complained: 1 })
    await countStore.add('2027-01-01', 'ses', 'service.notice', { sent: 500 })
    await countStore.add('2027-01-02', 'postmark', 'run.failed', { sent: 7 })
    await countStore.add('2025-12-31', 'ses', 'run.failed', { sent: 99 })

    const report = await controls.counts.report(true)

    expect(report.months.map(({ month, provider, sent }) => [month, provider, sent])).toEqual([
      ['2027-01', 'postmark', 7],
      ['2027-01', 'ses', 2500],
      ['2026-12', 'ses', 1000]
    ])
    expect(report.months[1]).toMatchObject({ bounced: 20, complained: 1, estimate: 0.25 })
    expect(report.months[1]?.kinds.map(({ kind }) => kind)).toEqual(['run.failed', 'service.notice'])
    expect(report.months[2]?.estimate).toBe(0.1)
    await controls.switches.setSettings({ pricePer1000: 0.2 })
    expect((await controls.counts.report(true)).months[1]?.estimate).toBe(0.5)
  })

  it('counts the month that began at the turn of a month apart, and the twelve before it', async () => {
    const { emails, controls, at } = setUp(new Date('2027-01-31T23:59:59Z'))

    await send(emails, K.RunFailed)
    at(new Date('2027-02-01T00:00:01Z'))
    await send(emails, K.RunFailed)

    expect((await controls.counts.report(true)).months.map(({ month, sent }) => [month, sent])).toEqual([
      ['2027-02', 1],
      ['2027-01', 1]
    ])
    expect(await controls.counts.monthTotal()).toBe(1)
  })

  it('tells the admins once in a month, when the count passes the number that was set, and again in the next month', async () => {
    const { emails, controls, at } = setUp(new Date('2027-01-10T10:00:00Z'))
    await controls.switches.setSettings({ warnAt: 3 })

    for (let each = 0; each < 5; each += 1) await send(emails, K.RunFailed)
    expect(controls.told).toHaveLength(1)
    expect(controls.told[0]).toMatchObject({
      kind: K.EmailsCountHigh,
      key: 'emails-count-ses-2027-01',
      params: { count: 3, limit: 3, provider: 'ses', month: '2027-01', estimate: 0.0003 }
    })

    at(new Date('2027-02-02T10:00:00Z'))
    for (let each = 0; each < 4; each += 1) await send(emails, K.RunFailed)
    expect(controls.told.map(({ key }) => key)).toEqual(['emails-count-ses-2027-01', 'emails-count-ses-2027-02'])
  })

  it('tells the admins when the number is set at or below a count that was passed already', async () => {
    const { emails, controls } = setUp()
    for (let each = 0; each < 4; each += 1) await send(emails, K.RunFailed)
    expect(controls.told).toHaveLength(0)

    await controls.switches.setSettings({ warnAt: 2 })
    await send(emails, K.RunFailed)
    await send(emails, K.RunFailed)

    expect(controls.told).toHaveLength(1)
    expect(controls.told[0]).toMatchObject({ params: { count: 5, limit: 2 } })
  })

  it('does not fail an email for a warning that was not told, and logs it', async () => {
    const { emails, controls } = setUp()
    await controls.switches.setSettings({ warnAt: 1 })
    const told = jest.spyOn(controls.told, 'push').mockImplementation(() => {
      throw new Error('the bell is down')
    })

    await expect(send(emails, K.RunFailed)).resolves.toBeUndefined()

    expect(told).toHaveBeenCalled()
    expect(failed).toHaveBeenCalled()
  })
})

describe('what SES tells, and the count (I-253)', () => {
  const sns = (message: unknown): string => JSON.stringify({ Type: 'Notification', Message: JSON.stringify(message) })
  const verifier: SnsVerifier = {
    verify: (raw) => Promise.resolve({ ok: true, message: raw as SnsMessage })
  }

  async function withEvents(): Promise<Harness & { events: EmailEvents }> {
    const setUpped = setUp()
    await send(setUpped.emails, K.RunFailed)
    const events = new EmailEvents(
      setUpped.log,
      setUpped.controls.counts,
      setUpped.controls.switches,
      verifier,
      () => Promise.resolve(),
      silent
    )
    return { ...setUpped, events }
  }
  const rowOf = (rows: readonly { kind: string }[], kind: string): unknown => rows.find((row) => row.kind === kind)

  it('counts a bounce and a complaint of an email once, on the day it was sent, though SES tells the same twice', async () => {
    const { events, controls } = await withEvents()
    const bounce = { eventType: 'Bounce', mail: { messageId: 'm1' }, bounce: { bounceType: 'Permanent' } }

    await events.take(sns({ eventType: 'Delivery', mail: { messageId: 'm1' } }))
    await events.take(sns(bounce))
    await events.take(sns(bounce))
    await events.take(sns({ eventType: 'Complaint', mail: { messageId: 'm1' }, complaint: {} }))
    await events.take(sns({ eventType: 'Complaint', mail: { messageId: 'm1' }, complaint: {} }))

    expect(rowOf(controls.countStore.rows, 'run.failed')).toEqual({
      day: '2027-01-10',
      provider: 'ses',
      kind: 'run.failed',
      sent: 1,
      bounced: 1,
      complained: 1
    })
  })

  it('counts nothing for a delivery, which is no loss', async () => {
    const { events, controls } = await withEvents()

    await events.take(sns({ eventType: 'Delivery', mail: { messageId: 'm1' } }))

    expect(controls.countStore.rows[0]).toMatchObject({ sent: 1, bounced: 0, complained: 0 })
  })

  it('counts the codes of the pool from the events of an email it does not know once an admin says that the pool sends through SES', async () => {
    const { events, controls } = await withEvents()
    await controls.switches.setSettings({ codesBySes: true })

    await events.take(sns({ eventType: 'Delivery', mail: { messageId: 'pool-1' } }))
    await events.take(sns({ eventType: 'Delivery', mail: { messageId: 'pool-2' } }))
    await events.take(sns({ eventType: 'Bounce', mail: { messageId: 'pool-3' }, bounce: {} }))
    await events.take(sns({ eventType: 'Complaint', mail: { messageId: 'pool-1' }, complaint: {} }))

    expect(rowOf(controls.countStore.rows, OTHER_EMAIL_KIND.Codes)).toEqual({
      day: '2027-01-10',
      provider: 'ses',
      kind: 'codes',
      sent: 3,
      bounced: 1,
      complained: 1
    })
  })

  it('counts no code while Cognito sends them, and warns of the event of an email it does not know', async () => {
    const { events, controls } = await withEvents()

    await events.take(sns({ eventType: 'Delivery', mail: { messageId: 'pool-1' } }))

    expect(rowOf(controls.countStore.rows, OTHER_EMAIL_KIND.Codes)).toBeUndefined()
    expect(warned).toHaveBeenCalled()
  })

  it('takes an event and counts nothing when the settings cannot be read', async () => {
    const { events, controls } = await withEvents()
    jest.spyOn(controls.settings, 'read').mockRejectedValue(new Error('down'))

    await expect(events.take(sns({ eventType: 'Delivery', mail: { messageId: 'pool-1' } }))).resolves.toBe(true)

    expect(rowOf(controls.countStore.rows, OTHER_EMAIL_KIND.Codes)).toBeUndefined()
    expect(EMAIL_STATUS.Sent).toBe('sent')
  })
})

describe('the settings of a person and the kinds of email (I-253)', () => {
  it('say for each event whether an admin stopped its email, whatever the person chose', async () => {
    const { controls } = setUp()
    const choices = new NotificationChoices(
      new MemoryChoices(),
      () => Promise.resolve(false),
      true,
      () => controls.switches.offKinds()
    )
    await choices.choose(ann, { scope: 'event', kind: K.RunFailed, channel: 'email', enabled: true })

    const events = async (): Promise<Record<string, boolean>> =>
      Object.fromEntries(
        (await choices.settingsOf(ann)).groups.flatMap(({ events: each }) =>
          each.map(({ kind, emailOff }) => [kind, emailOff])
        )
      )
    expect(await events()).toMatchObject({
      [K.AdminNotice]: true,
      [K.MaintenanceAnnounced]: true,
      [K.RunFailed]: false,
      [K.PasswordChanged]: false
    })
    await controls.switches.set('one', false)
    await controls.switches.set('everyone', true)
    expect(await events()).toMatchObject({
      [K.AdminNotice]: false,
      [K.RunFailed]: true,
      [K.AccountBlocked]: false
    })
    expect(
      (await choices.settingsOf(ann)).groups
        .flatMap(({ events: each }) => each)
        .find(({ kind }) => kind === K.RunFailed)
    ).toMatchObject({
      email: true,
      emailOff: true
    })
  })

  it('give a kind to every email that can be rendered: an email with no kind fails here', () => {
    for (const template of [...Object.keys(TITLES), ...Object.values(EMAIL_TEMPLATE)])
      expect([template, emailKindGroupOf(template)]).toEqual([template, expect.any(String)])
  })
})

describe('what the count does when the store or the events say little (I-253)', () => {
  it('counts a code that the provider delivered, and warns when it passes the number', async () => {
    const { controls } = setUp()
    await controls.switches.setSettings({ warnAt: 1 })

    await controls.counts.ofCode(EMAIL_STATUS.Delivered)

    expect(controls.countStore.rows[0]).toMatchObject({ kind: 'codes', sent: 1 })
    expect(controls.told).toHaveLength(1)
  })

  it('ignores what the provider says of an email that lost nothing, and logs a store that fails', async () => {
    const { controls } = setUp()

    await controls.counts.settled('run.failed', EMAIL_STATUS.Delivered, new Date('2027-01-10T10:00:00Z'))
    await controls.counts.settled('run.failed', EMAIL_STATUS.Sent, new Date('2027-01-10T10:00:00Z'))
    expect(controls.countStore.rows).toEqual([])

    jest.spyOn(controls.countStore, 'add').mockRejectedValue(new Error('down'))
    await controls.counts.settled('run.failed', EMAIL_STATUS.Bounced, new Date('2027-01-10T10:00:00Z'))
    await controls.counts.sent('run.failed')
    await controls.counts.ofCode(EMAIL_STATUS.Bounced)

    expect(failed).toHaveBeenCalledTimes(3)
  })

  it('reports an empty count, the codes as set, and the month before January as December', async () => {
    const { controls } = setUp(new Date('2026-12-15T10:00:00Z'))

    expect(await controls.counts.report(true)).toMatchObject({ months: [], codesCounted: false, provider: 'ses' })
    await controls.switches.setSettings({ codesBySes: true })
    expect((await controls.counts.report(false)).codesCounted).toBe(true)
    await controls.countStore.add('2026-12-31', 'ses', 'a', { sent: 3 })
    expect(await controls.counts.monthTotal()).toBe(3)
    expect(await controls.counts.monthTotal(new Date('2027-01-05T00:00:00Z'))).toBe(0)
  })

  it('sums a kind over the days of a month, and puts the kinds of the same number in the order of their names', async () => {
    const { controls } = setUp()
    await controls.countStore.add('2027-01-02', 'ses', 'b.kind', { sent: 2 })
    await controls.countStore.add('2027-01-03', 'ses', 'b.kind', { sent: 1 })
    await controls.countStore.add('2027-01-03', 'ses', 'a.kind', { sent: 3 })
    await controls.counts.sent('c.kind', new Date('2027-01-04T00:00:00Z'))

    const [month] = (await controls.counts.report(true)).months

    expect(month?.kinds.map(({ kind, sent }) => [kind, sent])).toEqual([
      ['a.kind', 3],
      ['b.kind', 3],
      ['c.kind', 1]
    ])
  })

  it('reads the settings, asks whether a group is on, and lists the kinds by group', async () => {
    const { controls } = setUp()

    expect(await controls.switches.settings()).toMatchObject({ everyoneOn: false, oneOn: true })
    expect(await controls.switches.isGroupOn('everyone')).toBe(false)
    expect(await controls.switches.isGroupOn('one')).toBe(true)
    const kinds = await controls.switches.kinds(true)
    expect(kinds.groups.map(({ group }) => group)).toEqual(['everyone', 'one', 'always'])
    expect(kinds.settings).toEqual({ pricePer1000: 0.1, warnAt: 3000, codesBySes: false })
  })
})
