import { z } from 'zod'

/** The codes of the API's errors; the pages translate them (record 0007). */
export const API_ERROR_CODE = {
  ValidationFailed: 'validation_failed',
  NotFound: 'not_found',
  /** Not signed in. */
  Unauthenticated: 'unauthenticated',
  /** A wrong email or password; which one is never told. */
  SignInRefused: 'sign_in_refused',
  /** The right password of an account whose email is not confirmed yet. */
  EmailNotConfirmed: 'email_not_confirmed',
  /** The right password of an account whose sign-in also asks for the code of its authenticator app (task 12.17). */
  SecondFactorNeeded: 'second_factor_needed',
  /** The wait for the authenticator app's code is over: the sign-in begins again. */
  SignInExpired: 'sign_in_expired',
  /** The account has a password already, so none is added. */
  PasswordExists: 'password_exists',
  /** The only way the account is signed in, which is never turned off. */
  LastSignInMethod: 'last_sign_in_method',
  /** The change needs a new sign-in with Google of this account, made in this session a few minutes ago at most. */
  GoogleConfirmationNeeded: 'google_confirmation_needed',
  /** A sign-up with an email that has an account. */
  EmailTaken: 'email_taken',
  /** The admins have closed the sign-up: no new account is made (task 12.16). */
  SignUpClosed: 'sign_up_closed',
  /** The terms of use and the privacy policy cannot be accepted yet: the deployment has not named the owner (task 14.5). */
  LegalNotPublished: 'legal_not_published',
  /** A new version of a legal page must take effect after the newest version of that page (task 14.11). */
  LegalVersionNotNewer: 'legal_version_not_newer',
  /** A new version of a legal page may be scheduled 90 days ahead at most (task 14.11). */
  LegalVersionTooFar: 'legal_version_too_far',
  /** A version of a legal page that took effect is kept: it is not cancelled (task 14.11). */
  LegalVersionTookEffect: 'legal_version_took_effect',
  /** The account waits on the waiting list for an admin's approval, and has only its waiting page. */
  AwaitingApproval: 'awaiting_approval',
  /** The account is being deleted: it has only its page of the deletion, the export and the way to keep it (task 12.18). */
  AccountDeleting: 'account_deleting',
  /** An admin blocked the account: its sessions ended, and its sign-in is refused until an admin unblocks it (task 13.3). */
  AccountBlocked: 'account_blocked',
  /** The user holds a role of the admin area, so no one blocks them: their roles are taken first (task 13.3). */
  UserIsAdmin: 'user_is_admin',
  /** The user waits on the waiting list, so there is nothing to block: the waiting list is theirs to approve (task 13.3). */
  UserNotActive: 'user_not_active',
  /** A password that the identity provider's policy refuses. */
  PasswordRefused: 'password_refused',
  /** A wrong or an expired code of a confirmation or of a reset; which one is never told. */
  CodeRefused: 'code_refused',
  /** The current password given to change the password is not the account's. */
  CurrentPasswordRefused: 'current_password_refused',
  /** A picture that is not a JPEG, or is larger than an avatar may be. */
  ImageRefused: 'image_refused',
  /** A report or a message whose text looks like a key or a token (task 18.2): it is kept nowhere, and the person is asked to take it out. */
  ReportSecret: 'report_secret',
  /** The user's new reports of the rolling 24 hours are used up (task 18.2). */
  ReportsUsed: 'reports_used',
  /** The user's messages to their reports of the rolling 24 hours are used up (task 18.2). */
  ReportMessagesUsed: 'report_messages_used',
  /** A closed report that its 14 days of opening again have passed (task 18.2): a new report is the way on. */
  ReportClosed: 'report_closed',
  /** A file sent for a video that is not of the type it says, or not one that the kind of file may be. */
  FileRefused: 'file_refused',
  /** A file larger than its kind may be; the API stops reading it. */
  FileTooLarge: 'file_too_large',
  /** An upload that does not say how long it is. */
  LengthRequired: 'length_required',
  /** An upload that stopped before its end. */
  UploadCut: 'upload_cut',
  /** The intro video that a request names is not in the list. */
  VideoNotFound: 'video_not_found',
  /** A file that a video names is not in the storage, or is one that no upload of this kind made. */
  VideoFileMissing: 'video_file_missing',
  /** A range of bytes that begins after the file's end. */
  RangeNotSatisfiable: 'range_not_satisfiable',
  /** A file that an uploaded video of the list names is not one to throw away. */
  VideoInUse: 'video_in_use',
  /** The list of intro videos is full. */
  TooManyVideos: 'too_many_videos',
  /** The identity provider refuses for a while after too many tries. */
  TooManyAttempts: 'too_many_attempts',
  /** The identity provider gives no answer, or none is configured: no one can sign in now. */
  IdentityUnavailable: 'identity_unavailable',
  /** The file storage gives no answer, or none is configured: no avatar can be kept or shown now. */
  FilesUnavailable: 'files_unavailable',
  /** A save over a version that is no longer the latest: another tab or device saved meanwhile. */
  VersionConflict: 'version_conflict',
  /** The bot may not be published: an admin blocked it or took its user's right to publish (task 25.1). */
  PublishRefused: 'publish_refused',
  /** A user's like of their own bot, which counts for nothing: none is made (task 25.5). */
  OwnBotLike: 'own_bot_like',
  /** The user has no name, and a bot that names its author needs one: an email never takes its place (task 25.1). */
  AuthorNameMissing: 'author_name_missing',
  /** A channel that the owner switched on for the public page is not a live Telegram channel of the bot, or its link is not an invitation link of Telegram, or its name is missing (I-243). */
  PublicChannelRefused: 'public_channel_refused',
  /** The stored settings of a bot hold what this version of the service cannot read, as after going back to an older version (I-179). */
  BotUnreadable: 'bot_unreadable',
  /** A token or a key that its service refused when it was checked. */
  SecretRefused: 'secret_refused',
  /** A feed address that is not HTTPS, added to a bot's sources: no run could read it. */
  FeedNotHttps: 'feed_not_https',
  /** A source's address that cannot be read: a feed's is an HTTPS URL of a site with a name, a site's is its domain. */
  SourceAddress: 'source_address',
  /** A second feed of a site that the bot reads a feed of already. */
  FeedSiteTaken: 'feed_site_taken',
  /** The network does not show a channel to the token's bot: a wrong address, or the bot is not in it. */
  ChannelNotFound: 'channel_not_found',
  /** The token's bot is in the channel but is not its administrator. */
  ChannelNotAdmin: 'channel_not_admin',
  /** The token's bot may not post in the channel. */
  ChannelNoPostRight: 'channel_no_post_right',
  /** The token's bot may not delete messages in the channel, which the retention needs. */
  ChannelNoDeleteRight: 'channel_no_delete_right',
  /** The address names a topic, and the chat is not a group with topics. */
  ChannelNotForum: 'channel_not_forum',
  /** The group has no topic of this number that takes a message. */
  ChannelTopicUnavailable: 'channel_topic_unavailable',
  /** A provider of the search or of the model gives no answer: a key cannot be checked now. */
  ProviderUnavailable: 'provider_unavailable',
  /** The network gives no answer: a token and its channel cannot be checked now. */
  TelegramUnavailable: 'telegram_unavailable',
  /** The user keeps as many Telegram bots here as the service allows. */
  TelegramBotLimit: 'telegram_bot_limit',
  /** The runs of the rolling 24 hours are used up. */
  RunLimit: 'run_limit',
  /** The bot is the user's own: its copy is made in the cabinet, and the public page offers none (task 25.6). */
  OwnBotCopy: 'own_bot_copy',
  /** What the public sees of a bot does not make a bot that is valid, so it cannot be copied (task 25.6). */
  BotNotCopyable: 'bot_not_copyable',
  /** The user's plan allows no more bots. */
  BotLimit: 'bot_limit',
  /** A bot with more topics than the user's plan allows a bot. */
  TopicLimit: 'topic_limit',
  /** A bot with more fixed items than the user's plan allows a bot. */
  FixedItemLimit: 'fixed_item_limit',
  /** The user has sent the day's tests of data requests. */
  DataRequestTestLimit: 'data_request_test_limit',
  /** A bot whose retention period is longer than the user's plan allows. */
  RetentionLimit: 'retention_limit',
  /** A sentence to set a bot up from that is longer than the user's plan allows (I-227). */
  SentenceLimit: 'sentence_limit',
  /** A bot that is shared with as many people as the owner's plan allows, the invitations that wait counted (task 22.5). */
  GuestsLimit: 'guests_limit',
  /** The test mode: the user has not said where they live. */
  TestResidenceNeeded: 'test_residence_needed',
  /** No test run in the European Economic Area, Switzerland or the United Kingdom (record 0013). */
  TestRegion: 'test_region',
  /** The service has no room for a test run now: its keys or its runs of the day are used up. */
  TestBusy: 'test_busy',
  /** The user's test runs in all are used up. */
  TestRunsUsed: 'test_runs_used',
  /** The user's test runs of the rolling 24 hours are used up. */
  TestRunsToday: 'test_runs_today',
  /** The test runs of the rolling 24 hours from the request's network address are used up. */
  TestAddressUsed: 'test_address_used',
  /** An admin closed the test mode for the user. */
  TestClosed: 'test_closed',
  /** A topic of the bot is not served by the test mode; `GET /bots/{botId}/test-refusal` says which. */
  TestTopicRefused: 'test_topic_refused',
  /** The judgements of the user's topics of the rolling 24 hours are used up. */
  TestJudgementsUsed: 'test_judgements_used',
  /** The user's bots set up from a sentence in the rolling 24 hours are used up (task 21.9). */
  IdeasUsed: 'ideas_used',
  /** No Telegram chat is joined, so nothing can be sent to it. */
  TelegramNotJoined: 'telegram_not_joined',
  /** The bot is running a run already. */
  RunInProgress: 'run_in_progress',
  /** A preview of the bot is not finished, and the bot runs one run at a time. */
  PreviewInProgress: 'preview_in_progress',
  /** A test post was asked for a channel that is off (task 21.14). */
  ChannelOff: 'channel_off',
  /** No run starts for a bot none of whose channels is live (task 21.14). */
  NoLiveChannel: 'no_live_channel',
  /** The bot has no draft of its settings to publish, discard or test (task 21.15). */
  NoDraft: 'no_draft',
  /** The draft was saved meanwhile, in another window: the page read an older revision (task 21.15). */
  DraftStale: 'draft_stale',
  /** The live settings were saved since the draft was made: publishing writes over them only when the user has seen them and says so (task 21.15). */
  DraftBehind: 'draft_behind',
  /** A post that waited for review was published, discarded or expired already: nothing changes (task 24.1). */
  ReviewDecided: 'review_decided',
  /** None of the channels that a waiting post was built for is live now, so it cannot be published (task 24.1). */
  ReviewNoLiveChannel: 'review_no_live_channel',
  /** The text a user left of a waiting post cannot be sent as it is: the network would read it differently, or it is empty (task 24.1). */
  ReviewEditRefused: 'review_edit_refused',
  /** No run starts for the bot of a blocked user. */
  BotOwnerBlocked: 'bot_owner_blocked',
  /** No run starts for a bot of an account that waits for its erasure. */
  BotOwnerDeleting: 'bot_owner_deleting',
  /** The bot is seen by the signed-in user as a guest, and the action needs more than the access the owner gave (task 22.1). */
  BotAccessMissing: 'bot_access_missing',
  /** An editor's save moves the posts elsewhere: a channel, its address or its mode changes, which only the bot's owner may do (task 22.1). */
  BotChannelsOwnerOnly: 'bot_channels_owner_only',
  RequestRefused: 'request_refused',
  /** A notification that cannot be switched off (task 15.4). */
  NotificationLocked: 'notification_locked',
  /** The signed-in user holds no role that gives the permission the route needs, or the route names none (task 13.1). */
  PermissionMissing: 'permission_missing',
  /** A role that gives, or a change that takes, a permission the admin does not hold themself. */
  PermissionNotHeld: 'permission_not_held',
  /** Another preset of limits has the name already (task 13.19). */
  LimitPresetNameTaken: 'limit_preset_name_taken',
  /** Another tag of the users has the title, in any case (task 13.20). */
  UserTagTitleTaken: 'user_tag_title_taken',
  /** A rule of the review before the bots library names the tag, so it is not deleted until it is taken out of the rule (task 25.10). */
  UserTagInUse: 'user_tag_in_use',
  /** A bot is added to a person who is not an active reader: one who stopped, was removed or is no reader yet (task 27.3). */
  ReaderNotActive: 'reader_not_active',
  /** "Add back" for a person an admin did not remove (task 27.3). */
  ReaderNotRemoved: 'reader_not_removed',
  /** A reader with an account has the account's language, which is not changed here (task 27.3). */
  ReaderHasAccount: 'reader_has_account',
  /** The service has no Telegram bot, so no link leads anywhere (task 27.3). */
  ReaderNoServiceBot: 'reader_no_service_bot',
  /** A request of a bot uses the secret, so it is not taken away until the request stops using it (I-196). */
  RequestSecretInUse: 'request_secret_in_use',
  /** The bot keeps as many secrets as it may, so a new name is not taken until one is taken away (I-196). */
  RequestSecretLimit: 'request_secret_limit',
  /** A rule of the review names a tag that is not there (deleted meanwhile), or names none (task 25.10). */
  ReviewRuleTagMissing: 'review_rule_tag_missing',
  /** Other requests kept changing a bot's public profile, so that a save could not be made: it is asked again (task 25.10). */
  ProfileBusy: 'profile_busy',
  /** A bot that is not in the bots library cannot be updated there: it is published first (I-199). */
  BotNotPublished: 'bot_not_published',
  /** An update or a first publishing of the bot waits for an admin, so it cannot be asked for again until they decide or the user takes it back (I-211). */
  UpdateWaiting: 'update_waiting',
  /** No update of the bot waits for an admin, so there is nothing to take back (I-211). */
  NoUpdateWaiting: 'no_update_waiting',
  /** The bot was changed after the admin read it, so it is not approved on what they read: it is read again (task 25.10). */
  ReviewStale: 'review_stale',
  /** The settings of the review were changed by another admin after this page read them: the page is read again (task 25.10). */
  ReviewSettingsStale: 'review_settings_stale',
  /** A bot that does not wait for a review cannot be approved or rejected (task 25.10). */
  ReviewNotWaiting: 'review_not_waiting',
  /** The list of the landing page was saved by another admin after this page read it: it is read again (I-234). */
  LandingListStale: 'landing_list_stale',
  /** A bot cannot be added to a list of the landing page that holds as many as its two numbers say (I-234). */
  LandingListFull: 'landing_list_full',
  /** A bot that is not public now cannot be added to a list of the landing page (I-234). */
  LandingBotNotPublic: 'landing_bot_not_public',
  /** The super-admin role, which is never changed or deleted. */
  RoleBuiltIn: 'role_built_in',
  /** Another role has the name already. */
  RoleNameTaken: 'role_name_taken',
  /** The super-admin role taken from the last user who holds it. */
  LastSuperAdmin: 'last_super_admin',
  /** The session of the request did not pass the authenticator app's challenge, which the admin area needs (record 0005, task 13.2). */
  SecondFactorRequired: 'second_factor_required',
  /** The website is under maintenance: a change is refused until an admin ends it (task 14.6). */
  Maintenance: 'maintenance',
  /** A maintenance is announced or on already, so another is not started: it is ended or cancelled first (task 14.6). */
  MaintenanceExists: 'maintenance_exists',
  /** There is no maintenance to end or cancel (task 14.6). */
  MaintenanceNone: 'maintenance_none',
  /** The time of a maintenance is in the past, too far ahead, or its end is not after its start (task 14.6). */
  MaintenanceTimeRefused: 'maintenance_time_refused',
  /** A user sent as many invitations today as one may (task 22.3). */
  InvitationLimit: 'invitation_limit',
  /** The owner invited their own address (task 22.3). */
  InvitationOwnAddress: 'invitation_own_address',
  /** The invitation is for another account: the address that it is for, masked, is in `address` (task 22.3). */
  InvitationOtherAccount: 'invitation_other_account',
  /** The bot cannot be handed over now: a run of it, a resend or a clearing of its posts works (task 22.6). */
  HandoverBusy: 'handover_busy',
  /** The bot does not fit the new owner's plan: the limits it passes are in `limits` (task 22.6). */
  HandoverDoesNotFit: 'handover_does_not_fit',
  /** A fetching server that was refused: the message is the reason's key (task 28.10). */
  FetcherRefused: 'fetcher_refused',
  /** What the fetching servers read was saved by another admin since the form was opened (task 28.10). */
  FetchingChanged: 'fetching_changed',
  /** The change would leave a source that no server reads (task 28.10). */
  FetchingUnread: 'fetching_unread',
  /** The server has requests that it has not finished (task 28.10). */
  FetchingBusy: 'fetching_busy',
  /** Buying is closed, or open only for a tag that the user does not hold: no checkout is made (task 17.3). */
  BuyingClosed: 'buying_closed',
  /** The user has a subscription that holds a plan already: its plan is changed instead of a second one bought (task 17.3). */
  SubscriptionExists: 'subscription_exists',
  /** The subscription cannot be changed now: it is ending, or a renewal of it is tried again (task 17.3). */
  SubscriptionBusy: 'subscription_busy',
  /** The payment gateway refused, or could not be reached; nothing was changed (task 17.3). */
  GatewayRefused: 'gateway_refused',
  /** The promo code does not work: unknown, off, expired or used up, told alike so that a guess learns nothing (task 17.5). */
  PromoCodeInvalid: 'promo_code_invalid',
  /** A promo code of that name exists already (task 17.5). */
  PromoCodeExists: 'promo_code_exists',
  /** The user has used this promo code already: a code is used once per user (task 17.5). */
  PromoCodeUsed: 'promo_code_used',
  /** The plan cannot be changed while a promo discount lasts; cancelling works (task 17.5). */
  DiscountActive: 'discount_active',
  /** The account had its trial already: an account has one (task 17.4). */
  TrialUsed: 'trial_used',
  /** A trial of the account is running already (task 17.4). */
  TrialRunning: 'trial_running',
  /** The account holds the plan of the trial or a bigger one, so a trial would give nothing (task 17.4). */
  TrialCovered: 'trial_covered',
  /** The user holds a plan for nothing as big as the one asked for: paying for it would be paying for what is free (task 17.6). */
  PlanGiven: 'plan_given',
  /** A plan cannot be given for nothing: it is the Free plan (task 17.6). */
  PlanGrantFreePlan: 'plan_grant_free_plan',
  /** The end of a gift is not in the future (task 17.6). */
  PlanGrantEndPast: 'plan_grant_end_past',
  /** The user pays for a plan as big as the gift, or would be given the custom plan while they pay (task 17.6). */
  PlanGrantAlreadyPaying: 'plan_grant_already_paying',
  /** What a user chose to keep active is more than the plan allows, or names what the account does not hold (task 17.9). */
  PlanChoiceRefused: 'plan_choice_refused',
  /** The bot was paused by the user's plan and the plan has no room for it: the user chooses what stays active instead (task 17.9). */
  BotPausedByPlan: 'bot_paused_by_plan',
  Internal: 'internal'
} as const

export type ApiErrorCode = (typeof API_ERROR_CODE)[keyof typeof API_ERROR_CODE]

/** The one shape of every error of the API. */
export const apiErrorSchema = z.object({
  code: z.enum(API_ERROR_CODE),
  message: z.string(),
  issues: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
  /** An address, masked, that the error names (an invitation for another account). */
  address: z.string().optional(),
  /** The limits of the new owner's plan that a bot passes (a handover that does not fit), by their names. */
  limits: z.array(z.string()).optional()
})

export type ApiError = z.infer<typeof apiErrorSchema>
