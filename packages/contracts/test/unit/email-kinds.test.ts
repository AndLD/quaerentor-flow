import { NOTIFICATION_KIND } from '@quaerentor/kernel/terms'
import { EMAIL_TEMPLATE } from '../../src/notifications/emails.js'
import {
  EMAIL_KIND_GROUP,
  EMAIL_KINDS,
  EMAIL_SWITCH_DEFAULT,
  emailKindGroupOf,
  emailKindsOf,
  OTHER_EMAIL_KIND
} from '../../src/notifications/email-kinds.js'
import {
  emailSendingSchema,
  setEmailSettingsSchema,
  setEmailSwitchSchema
} from '../../src/notifications/emails-admin.js'
import { API_ROUTES } from '../../src/routes.js'

const K = NOTIFICATION_KIND
const G = EMAIL_KIND_GROUP

describe('the kinds of email (I-253)', () => {
  it('give every kind of notification and every other email a group, so that an email with no kind fails here', () => {
    for (const name of [...Object.values(K), ...Object.values(EMAIL_TEMPLATE), ...Object.values(OTHER_EMAIL_KIND)])
      expect([name, emailKindGroupOf(name)]).toEqual([name, expect.stringMatching(/^(everyone|one|always)$/)])
    expect(EMAIL_KINDS).toHaveLength(new Set([...Object.values(K), ...Object.values(OTHER_EMAIL_KIND)]).size)
  })

  it('put the emails to every user in the first group: a maintenance, a new version of a legal text and an admin notice', () => {
    expect([...emailKindsOf(G.Everyone)].sort()).toEqual(
      [
        K.MaintenanceAnnounced,
        K.MaintenanceStarted,
        K.MaintenanceEnded,
        K.MaintenanceCancelled,
        K.TermsChanged,
        K.TermsChangeCancelled,
        K.AdminNotice
      ].sort()
    )
  })

  it('always send the codes, the security events, a blocked account, the erasure of an account, the approval and the money that failed', () => {
    const always = new Set<string>(emailKindsOf(G.Always))

    for (const name of [
      OTHER_EMAIL_KIND.Codes,
      OTHER_EMAIL_KIND.Approval,
      K.NewDeviceSignIn,
      K.PasswordChanged,
      K.EmailChanged,
      K.MfaEnabled,
      K.MfaDisabled,
      K.GoogleLinked,
      K.GoogleUnlinked,
      K.SignedOutEverywhere,
      K.AccountBlocked,
      K.DeletionScheduled,
      K.DeletionReminder,
      K.DeletionCancelled,
      K.PaymentFailed,
      K.PlanEnded
    ])
      expect(always.has(name)).toBe(true)
    expect(always.size).toBe(16)
  })

  it('send a run, a key, an invitation, an answer of support and the others to one person', () => {
    for (const name of [
      K.RunFailed,
      K.ApiKeyFailing,
      OTHER_EMAIL_KIND.BotInvitation,
      K.BotInvitation,
      K.ProblemReplied,
      K.PlanRenewed,
      K.TrialEnding,
      K.PlanChoice,
      K.EmailsCountHigh
    ])
      expect(emailKindGroupOf(name)).toBe(G.One)
  })

  it('split the kinds into the three groups with none left over and none twice', () => {
    const all = Object.values(G).flatMap((group) => emailKindsOf(group))

    expect([...all].sort()).toEqual([...EMAIL_KINDS].sort())
  })

  it('know no group for a name that is no kind, and start with the emails to every user off and those to one person on', () => {
    expect(emailKindGroupOf('a.kind_of_the_future')).toBeUndefined()
    expect(emailKindGroupOf('toString')).toBeUndefined()
    expect(EMAIL_SWITCH_DEFAULT).toEqual({ everyone: false, one: true })
  })
})

describe('the settings of the emails (I-253)', () => {
  it('take one flag for a switch, and nothing else', () => {
    expect(setEmailSwitchSchema.parse({ enabled: true })).toEqual({ enabled: true })
    expect(() => setEmailSwitchSchema.parse({ enabled: true, group: 'one' })).toThrow('Unrecognized')
  })

  it('take a price of at most four decimals, a whole number for the warning and the flag of the codes, and at least one of them', () => {
    expect(setEmailSettingsSchema.parse({ pricePer1000: 0.0875, warnAt: 3000, codesBySes: true })).toEqual({
      pricePer1000: 0.0875,
      warnAt: 3000,
      codesBySes: true
    })
    for (const bad of [
      {},
      { pricePer1000: 0.12345 },
      { pricePer1000: -1 },
      { pricePer1000: 1001 },
      { warnAt: 0 },
      { warnAt: 1.5 }
    ])
      expect(() => setEmailSettingsSchema.parse(bad)).toThrow()
  })

  it('show a form the box, the people and the month, and name the routes that the page uses', () => {
    expect(
      emailSendingSchema.parse({
        alsoByEmail: false,
        reach: 4,
        sentThisMonth: 10,
        provider: 'ses',
        confirmAbove: 100,
        emailsSent: true
      })
    ).toMatchObject({ reach: 4 })
    expect(API_ROUTES.getEmailCount.path).toBe('/admin/emails/count')
    expect(API_ROUTES.getEmailKinds.path).toBe('/admin/emails/kinds')
    expect(API_ROUTES.setEmailSwitch.path).toBe('/admin/emails/switches/{group}')
    expect(API_ROUTES.setEmailSettings.path).toBe('/admin/emails/settings')
    expect(API_ROUTES.getEmailSending.path).toBe('/admin/emails/sending')
  })
})
