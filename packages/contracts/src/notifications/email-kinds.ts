import { NOTIFICATION_KIND, type NotificationKind } from '@quaerentor/kernel/terms'
import { z } from 'zod'

// The one list of the kinds of email that the service sends or counts (I-253): each has a group, and an email with no kind does not compile.
// The two groups with a switch are chosen by an admin with `emails.manage`; the third is always sent. Adding a kind is one line of the list below.

/** The groups of the kinds: the emails to every user (a maintenance, a new legal version, an admin's notice), to one person, and those always sent. */
export const EMAIL_KIND_GROUP = { Everyone: 'everyone', One: 'one', Always: 'always' } as const
export type EmailKindGroup = (typeof EMAIL_KIND_GROUP)[keyof typeof EMAIL_KIND_GROUP]
export const emailKindGroupSchema = z.enum(EMAIL_KIND_GROUP)

/** The groups that have a switch, in the order the page shows them. */
export const EMAIL_SWITCH_GROUP = { Everyone: EMAIL_KIND_GROUP.Everyone, One: EMAIL_KIND_GROUP.One } as const
export type EmailSwitchGroup = (typeof EMAIL_SWITCH_GROUP)[keyof typeof EMAIL_SWITCH_GROUP]
export const emailSwitchGroupSchema = z.enum(EMAIL_SWITCH_GROUP)

/** At first the emails to every user are off, since one event for everybody sends as many emails as there are users, and those to one person are on. */
export const EMAIL_SWITCH_DEFAULT: Readonly<Record<EmailSwitchGroup, boolean>> = {
  [EMAIL_SWITCH_GROUP.Everyone]: false,
  [EMAIL_SWITCH_GROUP.One]: true
}

/**
 * The emails that are not the notification of a kind: the approval of a person of the waiting list, the invitation to a bot, and the codes of the
 * accounts, which the user pool sends and not the service (counted from SES's events once the pool sends through SES).
 */
export const OTHER_EMAIL_KIND = { Approval: 'approval', BotInvitation: 'bot-invitation', Codes: 'codes' } as const

/** The name of an email in the log and in the count: a notification's kind, or one of the others. */
export type EmailKind = NotificationKind | (typeof OTHER_EMAIL_KIND)[keyof typeof OTHER_EMAIL_KIND]

const K = NOTIFICATION_KIND
const O = OTHER_EMAIL_KIND
const G = EMAIL_KIND_GROUP

/**
 * The group of every kind. Always sent: the codes, the security events, an account blocked, the erasure of an account, the approval from the waiting
 * list, and a payment that failed or a plan that ended (a person who is not told loses what they paid for). A person's own choices (and what they
 * cannot switch off) still hold for each kind that is sent.
 */
export const EMAIL_KIND_GROUP_OF: Readonly<Record<EmailKind, EmailKindGroup>> = {
  [K.PostPublished]: G.One,
  [K.RunFailed]: G.One,
  [K.PostRejected]: G.One,
  [K.PostNotDelivered]: G.One,
  [K.PostPartlyDelivered]: G.One,
  [K.PostResent]: G.One,
  [K.PostTakenDown]: G.One,
  [K.RunCleared]: G.One,
  [K.PostAwaitsReview]: G.One,
  [K.BotPaused]: G.One,
  [K.BotPausedNoChat]: G.One,
  [K.BotLibraryBlocked]: G.One,
  [K.BotLibraryUnblocked]: G.One,
  [K.BotLibraryApproved]: G.One,
  [K.BotLibraryRejected]: G.One,
  [K.BotLibraryPromoted]: G.One,
  [K.BotLibraryOnLanding]: G.One,
  [K.RunsUsedUp]: G.One,
  [K.TestPossible]: G.One,
  [K.BotTokenLost]: G.One,
  [K.ApiKeyFailing]: G.One,
  [K.SourceStopped]: G.One,
  [K.SourceApproved]: G.One,
  [K.SourceRejected]: G.One,
  [K.LimitsChanged]: G.One,
  [K.AccountBlocked]: G.Always,
  [K.AccountUnblocked]: G.One,
  [K.DeletionScheduled]: G.Always,
  [K.DeletionReminder]: G.Always,
  [K.DeletionCancelled]: G.Always,
  [K.PublishRightTaken]: G.One,
  [K.PublishRightGiven]: G.One,
  [K.DataExportReady]: G.One,
  [K.TermsChanged]: G.Everyone,
  [K.TermsChangeCancelled]: G.Everyone,
  [K.ProblemReplied]: G.One,
  [K.ReportStatusChanged]: G.One,
  [K.SetupReminder]: G.One,
  [K.PaymentFailed]: G.Always,
  [K.PlanRenewed]: G.One,
  [K.PlanEnded]: G.Always,
  [K.TrialEnding]: G.One,
  [K.TrialLastDay]: G.One,
  [K.PlanChoice]: G.One,
  [K.NewDeviceSignIn]: G.Always,
  [K.PasswordChanged]: G.Always,
  [K.EmailChanged]: G.Always,
  [K.MfaEnabled]: G.Always,
  [K.MfaDisabled]: G.Always,
  [K.GoogleLinked]: G.Always,
  [K.GoogleUnlinked]: G.Always,
  [K.SignedOutEverywhere]: G.Always,
  [K.BotInvitation]: G.One,
  [K.BotInvitationAnswered]: G.One,
  [K.BotAccessChanged]: G.One,
  [K.BotManagerActed]: G.One,
  [K.DigestsWaiting]: G.One,
  [K.MaintenanceAnnounced]: G.Everyone,
  [K.MaintenanceStarted]: G.Everyone,
  [K.MaintenanceEnded]: G.Everyone,
  [K.MaintenanceCancelled]: G.Everyone,
  [K.AdminNotice]: G.Everyone,
  [K.BotAwaitsLibraryReview]: G.One,
  [K.PlacedBotChanged]: G.One,
  [K.UserJoined]: G.One,
  [K.WaitlistJoined]: G.One,
  [K.UserCapReached]: G.One,
  [K.RunsFailingInARow]: G.One,
  [K.SourceFailing]: G.One,
  [K.JobsPilingUp]: G.One,
  [K.Incident]: G.One,
  [K.ReportCreated]: G.One,
  [K.FreeTierNearLimit]: G.One,
  [K.ResourceNearLimit]: G.One,
  [K.DataRequestBlocked]: G.One,
  [K.FailedSignIns]: G.One,
  [K.RolesChanged]: G.One,
  [K.SubscriptionsRepaired]: G.One,
  [K.EmailBouncesRising]: G.One,
  [K.EmailsCountHigh]: G.One,
  [K.BackupFailed]: G.One,
  [K.DomainEnding]: G.One,
  [K.Deployed]: G.One,
  [K.DeploymentFailed]: G.One,
  [K.ServerWantsRestart]: G.One,
  [K.RunnerDown]: G.One,
  [K.BotUnreadable]: G.One,
  [K.ServiceDown]: G.One,
  [K.ServiceCheckFailed]: G.One,
  [K.ServiceKeyNearCap]: G.One,
  [K.ServiceKeySpent]: G.One,
  [K.AlarmEnded]: G.One,
  [O.Approval]: G.Always,
  [O.BotInvitation]: G.One,
  [O.Codes]: G.Always
}

/** Every kind, in the order of the list. */
export const EMAIL_KINDS = Object.keys(EMAIL_KIND_GROUP_OF) as readonly EmailKind[]

const isEmailKind = (name: string): name is EmailKind => Object.hasOwn(EMAIL_KIND_GROUP_OF, name)

/** The group of the kind that an email of the log is named by; none for a name that is not a kind (a kind of an older version, which is counted as it was). */
export const emailKindGroupOf = (name: string): EmailKindGroup | undefined =>
  isEmailKind(name) ? EMAIL_KIND_GROUP_OF[name] : undefined

/** The kinds of a group, in the order of the list. */
export const emailKindsOf = (group: EmailKindGroup): readonly EmailKind[] =>
  EMAIL_KINDS.filter((kind) => EMAIL_KIND_GROUP_OF[kind] === group)
