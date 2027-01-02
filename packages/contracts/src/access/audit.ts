import { z } from 'zod'

// The audit log of the admins' actions (task 13.8): who did what to which object, and when.

/** Every action the log records, one name each; a page adds its own with the actions it brings. */
export const AUDIT_ACTION = {
  RoleCreate: 'role.create',
  RoleUpdate: 'role.update',
  RoleDelete: 'role.delete',
  AdminGrantRole: 'admin.grant_role',
  AdminRevokeRole: 'admin.revoke_role',
  AdminFirstSuperAdmin: 'admin.first_super_admin',
  UserBlock: 'user.block',
  UserUnblock: 'user.unblock',
  UserSignOut: 'user.sign_out',
  UserResetAuthenticator: 'user.reset_authenticator',
  DeletionEraseNow: 'deletion.erase_now',
  DeletionCancel: 'deletion.cancel',
  UserLimits: 'user.limits',
  UserTestMode: 'user.test_mode',
  UserServiceKeys: 'user.service_keys',
  UserApplyLimitPreset: 'user.apply_limit_preset',
  LimitPresetCreate: 'limit_preset.create',
  LimitPresetUpdate: 'limit_preset.update',
  LimitPresetDelete: 'limit_preset.delete',
  UserTagCreate: 'user_tag.create',
  UserTagUpdate: 'user_tag.update',
  UserTagDelete: 'user_tag.delete',
  UserTagPut: 'user.tag_put',
  UserTagTake: 'user.tag_take',
  SignupSwitches: 'signup.switches',
  WaitlistApprove: 'waitlist.approve',
  WaitlistRemove: 'waitlist.remove',
  BotPause: 'bot.pause',
  BotResume: 'bot.resume',
  BotRun: 'bot.run',
  BotGuestEnd: 'bot.guest_end',
  RunClear: 'run.clear',
  PostTakeDown: 'post.take_down',
  PostResend: 'post.resend',
  QueueRetryJob: 'queue.retry_job',
  QueueDropJob: 'queue.drop_job',
  QueueRetryAll: 'queue.retry_all',
  QueueDropAll: 'queue.drop_all',
  BotRunnerGroup: 'bot.runner_group',
  NoticeSend: 'notice.send',
  ServiceKeyWithdraw: 'service_key.withdraw',
  ServiceKeyRestore: 'service_key.restore',
  TestModeLimits: 'test_mode.limits',
  ContentVisibility: 'content.visibility',
  SiteTexts: 'site_content.texts',
  SiteQuestions: 'site_content.questions',
  SiteTestimonials: 'site_content.testimonials',
  SiteSamples: 'site_content.samples',
  SitePhoto: 'site_content.photo',
  SiteVideoFile: 'site_content.video_file',
  SiteVideo: 'site_content.video',
  MaintenanceStart: 'maintenance.start',
  MaintenanceEnd: 'maintenance.end',
  DomainBlock: 'domain.block',
  DomainUnblock: 'domain.unblock',
  DefaultsSchedule: 'defaults.schedule',
  DefaultsPlanLimits: 'defaults.plan_limits',
  DefaultsNewBotSearch: 'defaults.new_bot_search',
  DefaultsStarterSet: 'defaults.starter_set',
  DefaultsStarterSource: 'defaults.starter_source',
  LegalPublish: 'legal.publish',
  LegalCancel: 'legal.cancel',
  BotSourceSwitch: 'bot.source_switch',
  OutletSwitch: 'outlet.switch',
  OutletsTakeSources: 'outlets.take_sources',
  OutletFeedSet: 'outlet.feed_set',
  OutletFeedRemove: 'outlet.feed_remove',
  OutletFeedSearch: 'outlet.feed_search',
  LibraryReview: 'library.review',
  LibraryEntryEdit: 'library.entry_edit',
  BotsLibraryBlock: 'bots_library.block',
  BotsLibraryUnblock: 'bots_library.unblock',
  BotsLibraryPromote: 'bots_library.promote',
  BotsLibraryUnpromote: 'bots_library.unpromote',
  /** A mark of a bot for the landing page and its end, until 0.2.12: the log still holds them, and nothing writes them now (I-234). */
  BotsLibraryLanding: 'bots_library.landing',
  BotsLibraryUnlanding: 'bots_library.unlanding',
  /** The landing page's list of one language was saved: its content, its order (I-234). */
  BotsLibraryLandingList: 'bots_library.landing_list',
  /** The order of one list was given to the others (I-234). */
  BotsLibraryLandingCopy: 'bots_library.landing_copy',
  /** The two numbers of the landing page's lists were set (I-234). */
  BotsLibraryLandingSettings: 'bots_library.landing_settings',
  BotsLibraryApprove: 'bots_library.approve',
  BotsLibraryReject: 'bots_library.reject',
  /** An admin changed the rules of the review before the bots library (task 25.10). */
  BotsLibraryReviewRules: 'bots_library.review_rules',
  PublishRightTake: 'user.publish_right_take',
  PublishRightGive: 'user.publish_right_give',
  /** The readers of a bot (task 27.3): the titles name no nickname, and the code of a link is never in an entry. */
  ReaderLinkMake: 'reader_link.make',
  ReaderLinkCancel: 'reader_link.cancel',
  ReaderBotAdd: 'reader.bot_add',
  ReaderBotTake: 'reader.bot_take',
  ReaderRemove: 'reader.remove',
  ReaderAddBack: 'reader.add_back',
  ReaderLanguage: 'reader.language',
  ReaderDelete: 'reader.delete',
  ReadersCleanup: 'readers.cleanup',
  /** The limit of an outside source was set, or put back to the default (task 28.5), and a refusal's pause of a source was ended by hand. */
  OutsideLimitSet: 'outside_limit.set',
  OutsideLimitReset: 'outside_limit.reset',
  OutsidePauseEnd: 'outside_pause.end',
  /** A fetching server was added, checked, paused, given a new secret or taken away, and what the servers read was saved (task 28.10). Never a secret. */
  FetcherAdd: 'fetcher.add',
  FetcherCheck: 'fetcher.check',
  FetcherPause: 'fetcher.pause',
  FetcherSecret: 'fetcher.secret',
  FetcherRemove: 'fetcher.remove',
  FetcherReads: 'fetcher.reads',
  /** A kind of message of the alarm chat was switched on or off (I-245). */
  AlarmSwitchSet: 'alarm_switch.set',
  /** The switch of the emails to every user, or to one person, was set; and the price, the warning of the count or the provider of the codes (I-253). */
  EmailSwitchSet: 'email_switch.set',
  EmailSettingsSet: 'email_settings.set',
  /** A plan's name or visibility was changed (task 17.2). */
  PlanChange: 'plan.change',
  /** The order of the plans was changed (task 17.2). */
  PlanOrder: 'plan.order',
  /** The prices of a plan were changed: a new price for each period that changed (task 17.2). */
  PlanPrices: 'plan.prices',
  /** The switch of buying was set: closed, open for a tag, or open to everyone (task 17.3). */
  BuyingSet: 'buying.set',
  /** A promo code was made, changed or switched off or on: the entry names the code and its rule, never a user (task 17.5). */
  PromoCodeCreate: 'promo_code.create',
  PromoCodeChange: 'promo_code.change',
  /** The length of the trial was set (task 17.4). */
  TrialSet: 'trial.set',
  /** An admin had a user's subscriptions compared with the gateway's at once (task 17.12). */
  BillingCompare: 'billing.compare',
  /** A request of the form "Contact sales" was deleted: the entry names no word of it (task 17.10). */
  SalesRequestDelete: 'sales_request.delete',
  /** A user was given a plan for nothing, with an end or without: the free subscription (tasks 17.10, 17.6). */
  UserPlanGive: 'user.plan_give',
  /** The plan given to a user was taken back (task 17.6). */
  UserPlanTakeBack: 'user.plan_take_back',
  /**
   * On the page of test payments, for the admin's own account and in the gateway's test store (task 17.15): a checkout made, the plan changed, a
   * cancellation at the end of the period, the test ended at once, an event sent that a test card cannot bring, and a test trial begun.
   */
  TestCheckout: 'test_payment.checkout',
  TestChange: 'test_payment.change',
  TestCancel: 'test_payment.cancel',
  TestEnd: 'test_payment.end',
  TestEvent: 'test_payment.event',
  TestTrial: 'test_payment.trial',
  /** The test store's customer page opened for the admin's own test subscription (task 17.15). */
  TestCustomerPage: 'test_payment.customer_page',
  /** An admin answered a report of a user: the entry names the report and never a word of the answer (task 18.4). */
  SupportAnswer: 'support.answer',
  /** An admin set the status of a report (task 18.4). */
  SupportReportStatus: 'support.report_status',
  /** An admin set the severity of an incident by hand (task 18.4). */
  SupportIncidentSeverity: 'support.incident_severity',
  /** An admin switched the clean-up of the closed incidents on or off, or set its days (task 18.4). */
  SupportCleanup: 'support.cleanup'
} as const

export type AuditAction = (typeof AUDIT_ACTION)[keyof typeof AUDIT_ACTION]

/** Every action of the log, in its order. */
export const AUDIT_ACTIONS: readonly AuditAction[] = Object.values(AUDIT_ACTION)

/** What an action was done to. */
export const AUDIT_TARGET = {
  Role: 'role',
  User: 'user',
  SignUp: 'signup',
  Bot: 'bot',
  Run: 'run',
  Job: 'job',
  Notice: 'notice',
  ServiceKey: 'service_key',
  TestMode: 'test_mode',
  LimitPreset: 'limit_preset',
  UserTag: 'user_tag',
  Content: 'content',
  Maintenance: 'maintenance',
  Domain: 'domain',
  Defaults: 'defaults',
  /** The settings of the review before the bots library (task 25.10), which no one id names. */
  BotsLibrary: 'bots_library',
  Legal: 'legal',
  Outlet: 'outlet',
  LibraryEntry: 'library_entry',
  /** A reader of a bot, by Telegram's numeric id (task 27.3). */
  Reader: 'reader',
  /** An invitation link, by its id and never its code. */
  ReaderLink: 'reader_link',
  /** The clean-up settings of the readers, which no one id names. */
  Readers: 'readers',
  /** An outside source, by its name or its host and never an address (task 28.5). */
  OutsideSource: 'outside_source',
  /** A fetching server, by its name, and the list of them as a whole for what they read (task 28.10). */
  FetchingServer: 'fetching_server',
  /** A kind of message of the alarm chat, by its name (I-245). */
  AlarmSwitch: 'alarm_switch',
  /** A group of the kinds of email (`everyone` or `one`), and the settings of the emails as a whole (I-253). */
  EmailSwitch: 'email_switch',
  EmailSettings: 'email_settings',
  /** A plan of the catalog, by its id, and the order of them as a whole (task 17.2). */
  Plan: 'plan',
  /** The switch of buying, one for the service (task 17.3). */
  Buying: 'buying',
  /** A promo code, by its id (task 17.5). */
  PromoCode: 'promo_code',
  /** A request of the form "Contact sales", by its id (task 17.10). */
  SalesRequest: 'sales_request',
  /** The admin's own test payments, by the admin's id (task 17.15). */
  TestPayments: 'test_payments',
  /** A report of a user, by its id (task 18.4). */
  SupportReport: 'support_report',
  /** An incident, by its id, and the settings of their clean-up as a whole (task 18.4). */
  Incident: 'incident',
  IncidentCleanup: 'incident_cleanup'
} as const

export type AuditTarget = (typeof AUDIT_TARGET)[keyof typeof AUDIT_TARGET]

/** The longest text the filter of the log takes. */
export const LONGEST_AUDIT_SEARCH = 100

/** The place in the list after which the next page begins: the newest entry is first, and the id breaks a tie of two. */
export const auditCursorSchema = z.strictObject({ at: z.iso.datetime(), id: z.uuid() })

/** A filter of the log, by a body so that an email is in no address and no log of one; the page after a cursor. */
export const auditSearchSchema = z.strictObject({
  action: z.enum(AUDIT_ACTION).optional(),
  /** Part of the email of the admin who acted, or their whole id. */
  admin: z.string().trim().max(LONGEST_AUDIT_SEARCH).optional(),
  /** The whole id of what was acted on. */
  target: z.string().trim().max(LONGEST_AUDIT_SEARCH).optional(),
  after: auditCursorSchema.optional()
})

/** One action of an admin as the log keeps it; no actor is the server's own command. */
export const auditEntrySchema = z.object({
  id: z.uuid(),
  at: z.iso.datetime(),
  actor: z.object({ id: z.uuid(), email: z.string().nullable() }).nullable(),
  action: z.string(),
  target: z.object({
    type: z.string(),
    id: z.string().nullable(),
    /** The email of a user who is the target, while the account exists. */
    email: z.string().nullable()
  }),
  /** What was set, or what names the object: never a secret or an email. */
  change: z.record(z.string(), z.unknown())
})

export const auditListSchema = z.object({
  entries: z.array(auditEntrySchema),
  /** The cursor of the next page; none on the last one. */
  next: auditCursorSchema.nullable()
})

export type AuditSearch = z.infer<typeof auditSearchSchema>
export type AuditEntry = z.infer<typeof auditEntrySchema>
export type AuditList = z.infer<typeof auditListSchema>
export type AuditCursor = z.infer<typeof auditCursorSchema>
