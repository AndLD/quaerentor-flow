import {
  GROUP_OF,
  isCarriedByTelegram,
  isEmailedApart,
  isToldInChat,
  isLockedNotification,
  isNotificationOn,
  NOTIFICATION_CHANNEL,
  NOTIFICATION_GROUP,
  NOTIFICATION_KIND,
  NOTIFICATION_KINDS_OF,
  type NotificationKind
} from '../../src/index.js'

const { App, Email, Telegram } = NOTIFICATION_CHANNEL
const none = { groups: {}, events: {} }

describe('the groups of the notifications', () => {
  it('hold every kind once', () => {
    const all = Object.values(NOTIFICATION_GROUP).flatMap((group) => NOTIFICATION_KINDS_OF[group])
    expect([...all].sort()).toEqual(Object.values(NOTIFICATION_KIND).sort())
  })

  it('keep the admins events together and the users apart', () => {
    for (const kind of Object.values(NOTIFICATION_KIND))
      expect(kind.startsWith('admin.')).toBe(GROUP_OF[kind] === NOTIFICATION_GROUP.Admin)
  })
})

describe('what cannot be switched off', () => {
  it('is the security events, an account blocked, its erasure, a payment that failed or a plan that ended, the terms changed, a planned maintenance and a service down', () => {
    const locked = Object.values(NOTIFICATION_KIND).filter(isLockedNotification)
    expect(locked).toEqual([
      NOTIFICATION_KIND.AccountBlocked,
      NOTIFICATION_KIND.DeletionScheduled,
      NOTIFICATION_KIND.DeletionReminder,
      NOTIFICATION_KIND.DeletionCancelled,
      NOTIFICATION_KIND.TermsChanged,
      NOTIFICATION_KIND.TermsChangeCancelled,
      NOTIFICATION_KIND.PaymentFailed,
      NOTIFICATION_KIND.PlanEnded,
      ...NOTIFICATION_KINDS_OF[NOTIFICATION_GROUP.Security],
      ...NOTIFICATION_KINDS_OF[NOTIFICATION_GROUP.Service].filter((kind) => kind !== NOTIFICATION_KIND.AdminNotice),
      NOTIFICATION_KIND.ServiceDown
    ])
  })

  it("is not the admins' notice to everyone, which a person may switch off by its event or by its group", () => {
    const off = { groups: { service: false }, events: {} }

    expect(isLockedNotification(NOTIFICATION_KIND.AdminNotice)).toBe(false)
    expect(GROUP_OF[NOTIFICATION_KIND.AdminNotice]).toBe(NOTIFICATION_GROUP.Service)
    expect(isNotificationOn(NOTIFICATION_KIND.AdminNotice, App, off)).toBe(false)
    expect(isNotificationOn(NOTIFICATION_KIND.AdminNotice, Email, off)).toBe(false)
    expect(isNotificationOn(NOTIFICATION_KIND.MaintenanceAnnounced, App, off)).toBe(true)
    expect(isNotificationOn(NOTIFICATION_KIND.AdminNotice, Email, { groups: {}, events: {} })).toBe(true)
  })

  it('is on whatever a person chose, for the website and for the email', () => {
    const off = {
      groups: Object.fromEntries(Object.values(NOTIFICATION_GROUP).map((group) => [group, false])),
      events: Object.fromEntries(Object.values(NOTIFICATION_KIND).map((kind) => [kind, false]))
    }
    for (const kind of Object.values(NOTIFICATION_KIND).filter(isLockedNotification))
      for (const channel of [App, Email]) expect(isNotificationOn(kind, channel, off)).toBe(true)
  })
})

describe('the rules of delivery', () => {
  const run: NotificationKind = NOTIFICATION_KIND.RunFailed
  const published: NotificationKind = NOTIFICATION_KIND.PostPublished

  it('send every notice to the website, and by email all but a post published and the admins events, without a choice', () => {
    expect(isNotificationOn(run, App, none)).toBe(true)
    expect(isNotificationOn(run, Email, none)).toBe(true)
    expect(isNotificationOn(published, App, none)).toBe(true)
    expect(isNotificationOn(published, Email, none)).toBe(false)
    // The answers to a request to the runner (I-115) are in the bell; the email only when a person chooses it
    for (const answer of [
      NOTIFICATION_KIND.PostResent,
      NOTIFICATION_KIND.PostTakenDown,
      NOTIFICATION_KIND.RunCleared
    ]) {
      expect(isNotificationOn(answer, App, none)).toBe(true)
      expect(isNotificationOn(answer, Email, none)).toBe(false)
      expect(isNotificationOn(answer, Email, { groups: {}, events: { [answer]: true } })).toBe(true)
    }
    expect(isNotificationOn(NOTIFICATION_KIND.UserJoined, App, none)).toBe(true)
    expect(isNotificationOn(NOTIFICATION_KIND.UserJoined, Email, none)).toBe(false)
  })

  it('follow the choice of a group, for the events that can be switched', () => {
    const off = { groups: { [NOTIFICATION_GROUP.BotsAndRuns]: false }, events: {} }
    expect(isNotificationOn(run, App, off)).toBe(false)
    expect(isNotificationOn(NOTIFICATION_KIND.SourceStopped, App, off)).toBe(true)
    expect(isNotificationOn(NOTIFICATION_KIND.AccountBlocked, App, { groups: { account: false }, events: {} })).toBe(
      true
    )
    expect(isNotificationOn(NOTIFICATION_KIND.LimitsChanged, App, { groups: { account: false }, events: {} })).toBe(
      false
    )
  })

  it('let an event beat its group, either way', () => {
    const groupOff = { groups: { [NOTIFICATION_GROUP.BotsAndRuns]: false }, events: { [run]: true } }
    expect(isNotificationOn(run, App, groupOff)).toBe(true)
    expect(isNotificationOn(NOTIFICATION_KIND.BotPaused, App, groupOff)).toBe(false)
    const eventOff = { groups: { [NOTIFICATION_GROUP.BotsAndRuns]: true }, events: { [run]: false } }
    expect(isNotificationOn(run, App, eventOff)).toBe(false)
    expect(isNotificationOn(published, Email, { groups: {}, events: { [published]: true } })).toBe(true)
  })
})

describe('Telegram', () => {
  const reminder = NOTIFICATION_KIND.SetupReminder

  it('carries the setup reminder and the post that waits for review, and tells the second in the chat as it happens', () => {
    expect(Object.values(NOTIFICATION_KIND).filter(isCarriedByTelegram)).toEqual([
      NOTIFICATION_KIND.PostAwaitsReview,
      reminder
    ])
    expect(Object.values(NOTIFICATION_KIND).filter(isToldInChat)).toEqual([NOTIFICATION_KIND.PostAwaitsReview])
  })

  it('has choices of its own: the website’s do not rule the reminder, and its own do', () => {
    const websiteOff = { groups: { [NOTIFICATION_GROUP.Account]: false }, events: { [reminder]: false } }
    expect(isNotificationOn(reminder, App, websiteOff)).toBe(false)
    expect(isNotificationOn(reminder, Telegram, none)).toBe(true)
    expect(isNotificationOn(reminder, Telegram, { groups: {}, events: { [reminder]: false } })).toBe(false)
    expect(isNotificationOn(reminder, Telegram, { groups: { [NOTIFICATION_GROUP.Account]: false }, events: {} })).toBe(
      false
    )
  })
})

describe('the invitation to a bot (task 22.3)', () => {
  it('is the one kind whose email is its own, never the notification’s, since a notification may hold no link', () => {
    expect(Object.values(NOTIFICATION_KIND).filter(isEmailedApart)).toEqual([NOTIFICATION_KIND.BotInvitation])
  })
})
