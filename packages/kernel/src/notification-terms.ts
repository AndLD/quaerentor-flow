/**
 * The kinds of notifications (Q21, the product specification's page on notifications). Names only: the pages write the words. A kind whose
 * event does not exist yet (the shared bots, the maintenance) is listed all the same, so that a person's choice of 15.4 knows it.
 */
/** The parameter of a notice for the admins that says a kind of the alarm chat of its own tells of the event already: the chat is not told of it twice. */
export const TOLD_BY_OWN_KIND = { told: 'own' } as const

export const NOTIFICATION_KIND = {
  PostPublished: 'post.published',
  RunFailed: 'run.failed',
  PostRejected: 'post.rejected',
  PostNotDelivered: 'post.not_delivered',
  PostPartlyDelivered: 'post.partly_delivered',
  /** What the runner did of a resend, a take-down or a clearing that a person asked for (I-115): its outcome is a parameter. */
  PostResent: 'post.resent',
  PostTakenDown: 'post.taken_down',
  RunCleared: 'run.cleared',
  /** A post waits for its user's review before it is published (task 24.3). */
  PostAwaitsReview: 'post.awaits_review',
  BotPaused: 'bot.paused',
  /** A bot whose only destination is the digest, paused because its user left the private chat (task 21.13). */
  BotPausedNoChat: 'bot.paused_no_chat',
  /** An admin blocked a bot of the user in the bots library, with a reason, or ended the block (task 25.7). */
  BotLibraryBlocked: 'bot.library_blocked',
  BotLibraryUnblocked: 'bot.library_unblocked',
  /** An admin approved a bot that waited for a review before the bots library, or rejected it with a reason (task 25.10). */
  BotLibraryApproved: 'bot.library_approved',
  BotLibraryRejected: 'bot.library_rejected',
  /** An admin promoted a bot of the user in the bots library, or chose it for the landing page; only good news, told once a day at most (I-200). */
  BotLibraryPromoted: 'bot.library_promoted',
  BotLibraryOnLanding: 'bot.library_on_landing',
  RunsUsedUp: 'runs.used_up',
  TestPossible: 'runs.test_possible',
  BotTokenLost: 'bot.token_lost',
  ApiKeyFailing: 'api_key.failing',
  SourceStopped: 'source.stopped',
  SourceApproved: 'source.approved',
  SourceRejected: 'source.rejected',
  LimitsChanged: 'account.limits_changed',
  AccountBlocked: 'account.blocked',
  AccountUnblocked: 'account.unblocked',
  DeletionScheduled: 'account.deletion_scheduled',
  DeletionReminder: 'account.deletion_reminder',
  /** An admin cancelled the deletion of the account (task 13.11). */
  DeletionCancelled: 'account.deletion_cancelled',
  /** An admin took the user's right to publish bots to the bots library, with a reason, or gave it back (task 25.7). */
  PublishRightTaken: 'account.publish_right_taken',
  PublishRightGiven: 'account.publish_right_given',
  DataExportReady: 'account.export_ready',
  /** A new version of the terms, the privacy policy or the cookie notice: its summary and its time are the parameters (I-154). */
  TermsChanged: 'account.terms_changed',
  /** A version that was told is cancelled before it took effect (I-154). */
  TermsChangeCancelled: 'account.terms_change_cancelled',
  /** An admin answered the user's report; when the answer also set the status, the notice names it, so that the user is told once (task 18.6). */
  ProblemReplied: 'account.problem_replied',
  /** An admin set the status of the user's report, with no answer (task 18.6). */
  ReportStatusChanged: 'account.report_status',
  /** A reminder in the user's private chat of Telegram, not in the cabinet or by email, to go on with the first setup or the guide (task 21.12). */
  SetupReminder: 'account.setup_reminder',
  /** A renewal of the paid plan failed and the gateway tries again, with the way to change the card (task 17.8). */
  PaymentFailed: 'account.payment_failed',
  /** The paid plan was renewed for another period (task 17.8). */
  PlanRenewed: 'account.plan_renewed',
  /** The paid plan ended: the tries of a failed renewal ran out, the cancellation's end came, or a refund or a dispute ended it (task 17.8). */
  PlanEnded: 'account.plan_ended',
  /** The trial of Pro ends in three days, and on its last day (task 17.4); the title of each says which. */
  TrialEnding: 'account.trial_ending',
  TrialLastDay: 'account.trial_last_day',
  /** The plan became smaller and the service paused bots, topics or fixed items: the user is told once what and where to choose what stays active (task 17.9). */
  PlanChoice: 'account.plan_choice',
  NewDeviceSignIn: 'security.new_device',
  PasswordChanged: 'security.password_changed',
  EmailChanged: 'security.email_changed',
  MfaEnabled: 'security.mfa_enabled',
  MfaDisabled: 'security.mfa_disabled',
  GoogleLinked: 'security.google_linked',
  GoogleUnlinked: 'security.google_unlinked',
  SignedOutEverywhere: 'security.signed_out_everywhere',
  BotInvitation: 'shared.invitation',
  BotInvitationAnswered: 'shared.invitation_answered',
  BotAccessChanged: 'shared.access_changed',
  /** A manager of a bot did what the owner answers for: published it, took it out, gave or took away a channel, a token or a key (task I-233). */
  BotManagerActed: 'shared.manager_acted',
  /** The digests wait because Telegram blocks or limits the service's bot (task 21.13). */
  DigestsWaiting: 'service.digests_waiting',
  MaintenanceAnnounced: 'service.maintenance_announced',
  MaintenanceStarted: 'service.maintenance_started',
  MaintenanceEnded: 'service.maintenance_ended',
  MaintenanceCancelled: 'service.maintenance_cancelled',
  AdminNotice: 'service.notice',
  /** A bot waits for an admin's review before it is in the bots library (task 25.10). */
  BotAwaitsLibraryReview: 'admin.bot_awaits_library_review',
  /** A bot that an admin promoted or chose for the landing page was changed by its user, and what everyone sees of it with it (I-208). */
  PlacedBotChanged: 'admin.placed_bot_changed',
  UserJoined: 'admin.user_joined',
  WaitlistJoined: 'admin.waitlist_joined',
  UserCapReached: 'admin.user_cap_reached',
  RunsFailingInARow: 'admin.runs_failing',
  SourceFailing: 'admin.source_failing',
  JobsPilingUp: 'admin.jobs_piling_up',
  Incident: 'admin.incident',
  /** A user began a report (task 18.5): it says no name and no word of the text. */
  ReportCreated: 'admin.report_created',
  FreeTierNearLimit: 'admin.free_tier_near_limit',
  ResourceNearLimit: 'admin.resource_near_limit',
  DataRequestBlocked: 'admin.data_request_blocked',
  FailedSignIns: 'admin.failed_sign_ins',
  RolesChanged: 'admin.roles_changed',
  /** The daily comparison of the subscriptions with the gateway's brought some to its state, or found one that only one side knows (task 17.12). */
  SubscriptionsRepaired: 'admin.subscriptions_repaired',
  EmailBouncesRising: 'admin.email_bounces',
  /** The emails of a month passed the number an admin set: the count, the provider and the cost are the parameters (I-253). */
  EmailsCountHigh: 'admin.emails_count_high',
  BackupFailed: 'admin.backup_failed',
  DomainEnding: 'admin.domain_ending',
  Deployed: 'admin.deployed',
  DeploymentFailed: 'admin.deployment_failed',
  ServerWantsRestart: 'admin.server_wants_restart',
  RunnerDown: 'admin.runner_down',
  /** The stored settings of a bot hold what this version cannot read, so the bot is left out of the schedules and the retention (I-179). */
  BotUnreadable: 'admin.bot_unreadable',
  ServiceDown: 'admin.service_down',
  ServiceCheckFailed: 'admin.service_check_failed',
  ServiceKeyNearCap: 'admin.service_key_near_cap',
  ServiceKeySpent: 'admin.service_key_spent',
  /** What the admins were told of as going on has ended: its `of` param names the kind, and the rest are the params it had (I-150). */
  AlarmEnded: 'admin.alarm_ended'
} as const

export type NotificationKind = (typeof NOTIFICATION_KIND)[keyof typeof NOTIFICATION_KIND]

/** The groups of the settings page (Q21): a person switches a group, or one event of it. The admins' events are a group of their own. */
export const NOTIFICATION_GROUP = {
  BotsAndRuns: 'bots_and_runs',
  KeysAndSources: 'keys_and_sources',
  Account: 'account',
  Security: 'security',
  SharedBots: 'shared_bots',
  Service: 'service',
  Admin: 'admin'
} as const

export type NotificationGroup = (typeof NOTIFICATION_GROUP)[keyof typeof NOTIFICATION_GROUP]

/** Where a notification reaches a person: the website, their email, or their private chat of Telegram. Each is chosen apart. */
export const NOTIFICATION_CHANNEL = { App: 'app', Email: 'email', Telegram: 'telegram' } as const

export type NotificationChannel = (typeof NOTIFICATION_CHANNEL)[keyof typeof NOTIFICATION_CHANNEL]

const G = NOTIFICATION_GROUP
const K = NOTIFICATION_KIND

/** The group of each kind; a kind with none would not compile. */
export const GROUP_OF: Readonly<Record<NotificationKind, NotificationGroup>> = {
  [K.PostPublished]: G.BotsAndRuns,
  [K.RunFailed]: G.BotsAndRuns,
  [K.PostRejected]: G.BotsAndRuns,
  [K.PostNotDelivered]: G.BotsAndRuns,
  [K.PostPartlyDelivered]: G.BotsAndRuns,
  [K.PostResent]: G.BotsAndRuns,
  [K.PostTakenDown]: G.BotsAndRuns,
  [K.RunCleared]: G.BotsAndRuns,
  [K.PostAwaitsReview]: G.BotsAndRuns,
  [K.BotPaused]: G.BotsAndRuns,
  [K.BotPausedNoChat]: G.BotsAndRuns,
  [K.BotLibraryBlocked]: G.BotsAndRuns,
  [K.BotLibraryUnblocked]: G.BotsAndRuns,
  [K.BotLibraryApproved]: G.BotsAndRuns,
  [K.BotLibraryRejected]: G.BotsAndRuns,
  [K.BotLibraryPromoted]: G.BotsAndRuns,
  [K.BotLibraryOnLanding]: G.BotsAndRuns,
  [K.RunsUsedUp]: G.BotsAndRuns,
  [K.TestPossible]: G.BotsAndRuns,
  [K.BotTokenLost]: G.KeysAndSources,
  [K.ApiKeyFailing]: G.KeysAndSources,
  [K.SourceStopped]: G.KeysAndSources,
  [K.SourceApproved]: G.KeysAndSources,
  [K.SourceRejected]: G.KeysAndSources,
  [K.LimitsChanged]: G.Account,
  [K.AccountBlocked]: G.Account,
  [K.AccountUnblocked]: G.Account,
  [K.DeletionScheduled]: G.Account,
  [K.DeletionReminder]: G.Account,
  [K.DeletionCancelled]: G.Account,
  [K.PublishRightTaken]: G.Account,
  [K.PublishRightGiven]: G.Account,
  [K.DataExportReady]: G.Account,
  [K.TermsChanged]: G.Account,
  [K.TermsChangeCancelled]: G.Account,
  [K.ProblemReplied]: G.Account,
  [K.ReportStatusChanged]: G.Account,
  [K.SetupReminder]: G.Account,
  [K.PaymentFailed]: G.Account,
  [K.PlanRenewed]: G.Account,
  [K.PlanEnded]: G.Account,
  [K.TrialEnding]: G.Account,
  [K.TrialLastDay]: G.Account,
  [K.PlanChoice]: G.Account,
  [K.NewDeviceSignIn]: G.Security,
  [K.PasswordChanged]: G.Security,
  [K.EmailChanged]: G.Security,
  [K.MfaEnabled]: G.Security,
  [K.MfaDisabled]: G.Security,
  [K.GoogleLinked]: G.Security,
  [K.GoogleUnlinked]: G.Security,
  [K.SignedOutEverywhere]: G.Security,
  [K.BotInvitation]: G.SharedBots,
  [K.BotInvitationAnswered]: G.SharedBots,
  [K.BotAccessChanged]: G.SharedBots,
  [K.BotManagerActed]: G.SharedBots,
  [K.DigestsWaiting]: G.Service,
  [K.MaintenanceAnnounced]: G.Service,
  [K.MaintenanceStarted]: G.Service,
  [K.MaintenanceEnded]: G.Service,
  [K.MaintenanceCancelled]: G.Service,
  [K.AdminNotice]: G.Service,
  [K.BotAwaitsLibraryReview]: G.Admin,
  [K.PlacedBotChanged]: G.Admin,
  [K.UserJoined]: G.Admin,
  [K.WaitlistJoined]: G.Admin,
  [K.UserCapReached]: G.Admin,
  [K.RunsFailingInARow]: G.Admin,
  [K.SourceFailing]: G.Admin,
  [K.JobsPilingUp]: G.Admin,
  [K.Incident]: G.Admin,
  [K.ReportCreated]: G.Admin,
  [K.FreeTierNearLimit]: G.Admin,
  [K.ResourceNearLimit]: G.Admin,
  [K.DataRequestBlocked]: G.Admin,
  [K.FailedSignIns]: G.Admin,
  [K.RolesChanged]: G.Admin,
  [K.SubscriptionsRepaired]: G.Admin,
  [K.EmailBouncesRising]: G.Admin,
  [K.EmailsCountHigh]: G.Admin,
  [K.BackupFailed]: G.Admin,
  [K.DomainEnding]: G.Admin,
  [K.Deployed]: G.Admin,
  [K.DeploymentFailed]: G.Admin,
  [K.ServerWantsRestart]: G.Admin,
  [K.RunnerDown]: G.Admin,
  [K.BotUnreadable]: G.Admin,
  [K.ServiceDown]: G.Admin,
  [K.ServiceCheckFailed]: G.Admin,
  [K.ServiceKeyNearCap]: G.Admin,
  [K.ServiceKeySpent]: G.Admin,
  [K.AlarmEnded]: G.Admin
}

const kindsOf = (group: NotificationGroup): readonly NotificationKind[] =>
  Object.values(K).filter((kind) => GROUP_OF[kind] === group)

/** The kinds of each group, in the order of the kinds. */
export const NOTIFICATION_KINDS_OF: Readonly<Record<NotificationGroup, readonly NotificationKind[]>> = {
  [G.BotsAndRuns]: kindsOf(G.BotsAndRuns),
  [G.KeysAndSources]: kindsOf(G.KeysAndSources),
  [G.Account]: kindsOf(G.Account),
  [G.Security]: kindsOf(G.Security),
  [G.SharedBots]: kindsOf(G.SharedBots),
  [G.Service]: kindsOf(G.Service),
  [G.Admin]: kindsOf(G.Admin)
}

/**
 * What cannot be switched off (Q21): the security events, an account blocked, the erasure of the account, a payment that failed or a plan that ended, the terms changed, a planned maintenance, and for the admins a service down.
 * An admin's notice to everyone is the one event of the service's group that a person may switch off.
 */
const LOCKED_KINDS: ReadonlySet<NotificationKind> = new Set<NotificationKind>([
  ...NOTIFICATION_KINDS_OF[G.Security],
  K.AccountBlocked,
  // The erasure of the account and the money (I-253): what the admins' switches never stop, a person's unsubscribe of their group never stops either
  K.DeletionScheduled,
  K.DeletionReminder,
  K.DeletionCancelled,
  K.PaymentFailed,
  K.PlanEnded,
  K.TermsChanged,
  K.TermsChangeCancelled,
  ...NOTIFICATION_KINDS_OF[G.Service].filter((kind) => kind !== K.AdminNotice),
  K.ServiceDown
])

export const isLockedNotification = (kind: NotificationKind): boolean => LOCKED_KINDS.has(kind)

/** What a person chose for one channel: a whole group, or one event (which beats its group). Only what was chosen is kept. */
export interface ChannelChoices {
  readonly groups: Readonly<Partial<Record<NotificationGroup, boolean>>>
  readonly events: Readonly<Partial<Record<NotificationKind, boolean>>>
}

/**
 * The kinds that the service sends to a person's private chat of Telegram, which only these kinds have a switch for. Their choices are kept apart
 * from the website's (I-143): the setup reminder is sent by Telegram alone, so the website's switch must not rule it.
 */
const TELEGRAM_KINDS: ReadonlySet<NotificationKind> = new Set<NotificationKind>([K.SetupReminder, K.PostAwaitsReview])

/**
 * The kinds that are told in the private chat as they happen, beside the website and the email (task 24.3); the setup reminder is carried by
 * Telegram too, but by its own look and not by an event.
 */
const CHAT_NOTICE_KINDS: ReadonlySet<NotificationKind> = new Set<NotificationKind>([K.PostAwaitsReview])

export const isToldInChat = (kind: NotificationKind): boolean => CHAT_NOTICE_KINDS.has(kind)

export const isCarriedByTelegram = (kind: NotificationKind): boolean => TELEGRAM_KINDS.has(kind)

/**
 * The kinds whose email is not the notification's: it goes by a path of its own, to an address and with a link that no notification may hold
 * (the invitation to a bot, task 22.3), so the notification reaches the website alone.
 */
const EMAILED_APART: ReadonlySet<NotificationKind> = new Set<NotificationKind>([K.BotInvitation])

export const isEmailedApart = (kind: NotificationKind): boolean => EMAILED_APART.has(kind)

/**
 * What goes wrong with a bot, and is told to its owner as before (task 22.5): an editor of a bot shared with them may switch the same on for that bot, and it is off at first.
 * No kind of the owner's keys, tokens or chats is among them: a guest is told nothing of those. The notice that an editor gets has no reason in it.
 */
const BOT_TROUBLE: ReadonlySet<NotificationKind> = new Set<NotificationKind>([
  K.RunFailed,
  K.PostRejected,
  K.PostNotDelivered,
  K.PostPartlyDelivered,
  K.BotPaused,
  K.SourceStopped
])

export const isBotTrouble = (kind: NotificationKind): boolean => BOT_TROUBLE.has(kind)

/** The params of a notice of bot trouble that an editor may see: no word of why, which may name the owner's key or channel. */
export const GUEST_NOTICE_PARAMS_OMITTED: readonly string[] = ['reason', 'channel']

/** The answers to what a person asked the runner to do: the website tells them, and the email only when the person chooses it (I-115). */
const ANSWER_KINDS: ReadonlySet<NotificationKind> = new Set<NotificationKind>([
  K.PostResent,
  K.PostTakenDown,
  K.RunCleared
])

/**
 * Without a choice: every notice reaches the website, and the email too, but for a post published, the answers to a person's own requests and the
 * admins' events, which are many; Telegram carries its few kinds.
 */
export const isNotificationOnByDefault = (kind: NotificationKind, channel: NotificationChannel): boolean =>
  channel === NOTIFICATION_CHANNEL.App ||
  (kind !== K.PostPublished && !ANSWER_KINDS.has(kind) && GROUP_OF[kind] !== G.Admin)

/** Whether a notification of the kind reaches a person by the channel: what cannot be switched off always, else the event's choice, the group's, the default. */
export function isNotificationOn(
  kind: NotificationKind,
  channel: NotificationChannel,
  choices: ChannelChoices
): boolean {
  if (isLockedNotification(kind)) return true
  return choices.events[kind] ?? choices.groups[GROUP_OF[kind]] ?? isNotificationOnByDefault(kind, channel)
}
