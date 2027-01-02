import type { z } from 'zod'
import { accountSchema, signedOutSchema, signInSchema, signUpStatusSchema } from './accounts/account.js'
import {
  adminListSchema,
  adminSchema,
  findAdminSchema,
  ownAccessSchema,
  permissionCatalogSchema,
  roleInputSchema,
  roleListSchema,
  roleSchema
} from './access/access.js'
import { auditListSchema, auditSearchSchema } from './access/audit.js'
import {
  acceptedInvitationSchema,
  botGiftListSchema,
  botGuestListSchema,
  botInvitationListSchema,
  changeGuestAccessSchema,
  declineInvitationSchema,
  invitationLinkSchema,
  botSharingSchema,
  botStandingSchema,
  invitedSchema,
  handBotOverSchema,
  inviteGuestSchema,
  myInvitationListSchema,
  openInvitationSchema,
  myInvitationSchema
} from './bots/bot-invitation.js'
import { outletSettingsSchema } from './admin/outlet-settings.js'
import { automaticSourcesSchema } from './bots/bot-version.js'
import { botVersionDetailSchema, botVersionPageSchema, botVersionSearchSchema } from './bots/bot-history.js'
import { accountDeletionSchema, requestDeletionSchema } from './accounts/deletion.js'
import { signInMethodsSchema } from './accounts/federation.js'
import {
  accountSecuritySchema,
  activeSessionsSchema,
  addPasswordSchema,
  authenticatorCodeSchema,
  authenticatorSecretSchema,
  passwordProofSchema
} from './accounts/security.js'
import {
  avatarSchema,
  AVATAR_CONTENT_TYPE,
  changeEmailSchema,
  changePasswordSchema,
  confirmEmailChangeSchema,
  updateAccountSchema
} from './accounts/profile.js'
import { changedSchema, forgotPasswordSchema, resetPasswordSchema } from './accounts/password-reset.js'
import {
  confirmedSchema,
  confirmSignUpSchema,
  resendConfirmationSchema,
  sentSchema,
  signUpSchema
} from './accounts/registration.js'
import { maintenanceStateSchema, startMaintenanceSchema } from './site/maintenance.js'
import {
  legalAcceptanceSchema,
  legalAdminSchema,
  legalCancelledSchema,
  legalNoticeSchema,
  legalPageSchema,
  legalPublishedSchema,
  publishLegalSchema
} from './legal/legal.js'
import {
  contentAccessSchema,
  contentStateListSchema,
  contentStateSchema,
  setContentVisibilitySchema
} from './site/content.js'
import {
  saveSiteTextsSchema,
  sitePhotoSchema,
  sitePhotoUploadSchema,
  SITE_PHOTO_CONTENT_TYPE,
  siteChangeSchema,
  siteContentSchema,
  siteQuestionsSchema,
  siteSamplesSchema,
  siteTestimonialsSchema,
  siteWordsSchema
} from './site/texts.js'
import {
  adminIntroVideosSchema,
  introVideoDraftSchema,
  saveIntroPlacesSchema,
  saveIntroVideoSchema,
  siteVideoFileSchema
} from './site/intro-videos.js'
import { botIdeaSchema, createBotIdeaSchema, ideaAllowanceSchema } from './bots/bot-idea.js'
import {
  createReportMessageSchema,
  createReportSchema,
  reportAllowanceSchema,
  reportListSchema,
  reportSchema
} from './support/reports.js'
import {
  answerReportSchema,
  incidentCleanupSchema,
  setIncidentSeveritySchema,
  setReportStatusSchema,
  supportIncidentFilterSchema,
  supportIncidentListSchema,
  supportIncidentSchema,
  supportReportFilterSchema,
  supportReportListSchema,
  supportReportSchema
} from './support/support-admin.js'
import { postPreviewRequestSchema, postPreviewSchema } from './bots/post-preview.js'
import {
  addDestinationSchema,
  botListSchema,
  botNameSchema,
  botSchema,
  createBotSchema,
  deletedSchema,
  updateBotSchema
} from './bots/bot.js'
import {
  apiKeyListSchema,
  botApiKeyListSchema,
  apiKeySchema,
  apiKeyStatusSchema,
  botsWithOwnKeysSchema,
  destinationTokenSchema,
  destinationTokenStatusSchema
} from './bots/secrets.js'
import { newTelegramLinkSchema, telegramChatSchema, telegramLinkSchema } from './telegram/chat.js'
import {
  addTelegramBotSchema,
  channelConnectionAnswerSchema,
  newChannelConnectionSchema,
  userTelegramBotSchema,
  botTelegramBotsSchema,
  userTelegramBotsSchema
} from './telegram/bots.js'
import {
  startTestRunSchema,
  testModeSchema,
  testPostStatusSchema,
  testRefusalSchema,
  testResidenceSchema
} from './test-mode/test-mode.js'
import { setupMarkedSchema, setupMarkSchema } from './test-mode/setup-marks.js'
import {
  fixedItemTestResultSchema,
  fixedItemTestSchema,
  requestSecretListSchema,
  requestSecretSchema,
  requestSecretStatusSchema
} from './bots/fixed-item-editor.js'
import { botDraftSchema, publishDraftSchema, trySettingsChoiceSchema, saveDraftSchema } from './bots/bot-draft.js'
import { healthSchema } from './health.js'
import { plansSchema, usageSchema } from './plans/limits.js'
import { planChoiceSchema, savePlanChoiceSchema } from './billing/plan-choice.js'
import { adminTrialSchema, myTrialSchema, setTrialSchema } from './billing/trial.js'
import { adminTestPaymentsSchema, sendTestEventSchema, startTestCheckoutSchema } from './billing/test-payments.js'
import {
  billingListSchema,
  billingSearchSchema,
  billingTotalsSchema,
  paymentListSchema,
  paymentSearchSchema,
  userBillingSchema
} from './billing/admin-billing.js'
import {
  adminBuyingSchema,
  buyingStatusSchema,
  changeSubscriptionSchema,
  checkoutSchema,
  customerPageSchema,
  mySubscriptionSchema,
  setBuyingSchema,
  startCheckoutSchema,
  webhookReceivedSchema
} from './billing/subscriptions.js'
import {
  adminPromoCodesSchema,
  changePromoCodeSchema,
  checkedPromoCodeSchema,
  checkPromoCodeSchema,
  createPromoCodeSchema,
  promoCodeChangedSchema
} from './billing/promo-codes.js'
import { givePlanGrantSchema, userPlanGrantsSchema } from './plans/grants.js'
import { contactSalesSchema, contactSalesSentSchema, salesRequestsSchema } from './plans/sales.js'
import { comparisonReportSchema } from './billing/comparison.js'
import {
  adminPlansSchema,
  changePlanSchema,
  planChangedSchema,
  planOrderSchema,
  setPlanPricesSchema
} from './plans/catalog.js'
import {
  adminUserDetailSchema,
  adminUserLimitsSchema,
  userServiceKeysSchema,
  userTestModeSchema,
  adminUserListSchema,
  limitOverrideSchema,
  userSearchSchema
} from './admin/users.js'
import { blockDomainSchema, blockedDomainsSchema, dataRequestHostsSchema } from './admin/data-requests.js'
import { outsideLimitSchema, outsideSourceSchema, outsideSourcesSchema } from './admin/outside-sources.js'
import {
  alarmSwitchSchema,
  alarmSwitchesOffSchema,
  alarmSwitchesSchema,
  setAlarmSwitchSchema
} from './notifications/alarm-kinds.js'
import {
  addFetchingServerSchema,
  addedFetchingServerSchema,
  checkFetchingServerSchema,
  checkedFetchingServerSchema,
  fetchingServersSchema,
  pauseFetchingServerSchema,
  removeFetchingServerSchema,
  saveFetchingRulesSchema
} from './admin/fetching-servers.js'
import {
  authenticatorResetSchema,
  deletionCancelledSchema,
  deletionErasedSchema,
  pendingDeletionListSchema,
  userSignedOutSchema
} from './admin/user-security.js'
import {
  admissionPreviewSchema,
  admissionResultSchema,
  admitNextSchema,
  signUpSettingsSchema,
  signUpSwitchesSchema,
  waitingListSchema,
  waitlistGroupsSchema
} from './admin/signup.js'
import {
  adminBotDetailSchema,
  adminBotVersionDetailSchema,
  adminBotVersionPageSchema,
  adminBotListSchema,
  adminBotSchema,
  adminBotSearchSchema,
  clearRunAnswerSchema,
  clearRunRequestSchema
} from './admin/bots.js'
import {
  adminLibraryEntrySchema,
  adminLibraryListSchema,
  adminLibrarySearchSchema,
  editLibraryEntrySchema,
  reviewLibraryEntrySchema
} from './admin/library.js'
import {
  adminBotsLibraryListSchema,
  approveLibraryBotSchema,
  rejectLibraryBotSchema,
  adminBotsLibrarySearchSchema,
  adminLibraryBotSchema,
  libraryPlaceSchema,
  libraryReasonSchema,
  publishRightSchema
} from './admin/bots-library.js'
import { reviewDecisionSchema, reviewSettingsSchema, saveReviewSettingsSchema } from './admin/bots-library-review.js'
import {
  copyLandingOrderSchema,
  landingSettingsSchema,
  landingStateSchema,
  saveLandingListSchema
} from './admin/landing-lists.js'
import {
  adminBotSourcesSchema,
  adminOutletListSchema,
  adminOutletSchema,
  adminOutletSearchSchema,
  feedSearchQueuedSchema,
  setBotSourceSchema,
  setOutletFeedSchema,
  setOutletSchema
} from './admin/search.js'
import {
  adminPostListSchema,
  adminPostSearchSchema,
  adminPostStatisticsSchema,
  botStatisticsSchema
} from './admin/posts.js'
import {
  adminQueuesSchema,
  adminRunnersSchema,
  failedJobsActionSchema,
  failedJobsHandledSchema,
  runnerBotsRequestSchema,
  runnerBotsSchema,
  runnerGroupChangedSchema,
  runnerGroupChangeSchema
} from './admin/operations.js'
import {
  adminDashboardSchema,
  deadLetterActionSchema,
  deadLetterHandledSchema,
  usageSeriesSchema
} from './admin/dashboard.js'
import {
  applyLimitPresetSchema,
  limitPresetDeletedSchema,
  limitPresetListSchema,
  limitPresetSchema,
  saveLimitPresetSchema
} from './admin/limit-presets.js'
import {
  saveUserTagSchema,
  userTagDeletedSchema,
  userTagListSchema,
  userTagSchema,
  userTagsOfUserSchema
} from './admin/user-tags.js'
import {
  adminReaderListSchema,
  adminReaderSchema,
  changeReaderLanguageSchema,
  makeReaderLinkSchema,
  readerBotOptionListSchema,
  readerCleanupSchema,
  readerDeletedSchema,
  readerLinkCancelledSchema,
  readerLinkListSchema,
  readerSearchSchema,
  readerSettingsSchema,
  shownReaderLinkSchema
} from './admin/readers.js'
import {
  starterCandidatesSchema,
  starterLanguagesSchema,
  starterOrderSchema,
  starterSearchSchema,
  starterSetsSchema
} from './admin/starter-sets.js'
import { defaultsChangedSchema, newBotSearchSchema, planLimitsSchema, serviceDefaultsSchema } from './admin/defaults.js'
import { scheduleSchema } from './bots/bot-configuration.js'
import { serviceActionSchema, serviceResourcesSchema, testLimitsSchema } from './admin/service-resources.js'
import {
  addBotSourceSchema,
  botSourceListSchema,
  librarySchema,
  markBotSourceSchema,
  removeBotSourceSchema
} from './library/bot-sources.js'
import {
  publishReviewSchema,
  queuedSchema,
  reviewPreviewSchema,
  runDetailSchema,
  runListSchema,
  runSchema
} from './runs/run.js'
import {
  notificationListSchema,
  notificationSearchSchema,
  notificationsReadSchema
} from './notifications/notifications.js'
import {
  emailLogListSchema,
  emailLogSearchSchema,
  unsubscribedSchema,
  unsubscribeSchema
} from './notifications/emails.js'
import { noticeAudienceSchema, noticeSentSchema, sendNoticeSchema } from './notifications/notices.js'
import {
  emailCountSchema,
  emailKindsSchema,
  emailSendingSchema,
  emailSettingsSchema,
  emailSwitchSchema,
  setEmailSettingsSchema,
  setEmailSwitchSchema
} from './notifications/emails-admin.js'
import { adminGuestEndedSchema, adminGuestListSchema, adminSharedBotListSchema } from './admin/guests.js'
import { chooseNotificationSchema, notificationSettingsSchema } from './notifications/settings.js'
import {
  chooseSharedBotNoticeSchema,
  sharedBotNoticeSchema,
  sharedBotNoticesSchema
} from './notifications/shared-bots.js'
import {
  botLikeSchema,
  botProfileSchema,
  myLikesQuestionSchema,
  myLikesSchema,
  publicBotRunsSchema,
  copiedBotSchema,
  copyCheckSchema,
  copyPublicBotSchema,
  publicBotSchema,
  tagSuggestionsSchema,
  updateBotProfileSchema
} from './bots-library/bots-library.js'
import { libraryLandingSchema, libraryPageSchema, librarySearchSchema } from './bots-library/library-list.js'
import { botReadersSchema, testPostReadersSchema } from './readers/bot-readers.js'
import { openReaderInvitationSchema, readerInvitationPageSchema } from './readers/reader-invitation-page.js'

/** An answer that is the bytes of a file, not JSON: its media type. */
export interface FileAnswer {
  readonly file: string
}

/** An answer that sends the browser on to another address (a 302 with its `Location`), not JSON. */
export interface RedirectAnswer {
  readonly redirect: true
}

/** One route of the API: the API validates by its schemas and describes it in its OpenAPI document. */
export interface ApiRoute {
  readonly method: 'get' | 'post' | 'put' | 'patch' | 'delete'
  /** The path under the API's prefix. */
  readonly path: `/${string}`
  readonly operationId: string
  readonly summary: string
  readonly body?: z.ZodType
  /** The media types of a body that is the raw bytes of a file, not JSON. */
  readonly upload?: readonly string[]
  readonly response: z.ZodType | FileAnswer | RedirectAnswer
}

export const API_ROUTES = {
  health: {
    method: 'get',
    path: '/health',
    operationId: 'getHealth',
    summary: 'The API answers',
    response: healthSchema
  },
  ready: {
    method: 'get',
    path: '/ready',
    operationId: 'getReadiness',
    summary: 'The API has started and reaches what it needs; 503 otherwise',
    response: healthSchema
  },
  getAlarmSwitchesOff: {
    method: 'get',
    path: '/alarm-switches',
    operationId: 'getAlarmSwitchesOff',
    summary:
      "The kinds of message of the alarm chat that are switched off, by name and nothing else, for the server's scripts and the watch from outside, which must work when the service does not and keep their last copy; open to everyone and never cached, since it holds nothing secret and opens nothing else",
    response: alarmSwitchesOffSchema
  },
  listAlarmSwitches: {
    method: 'get',
    path: '/admin/alarm-switches',
    operationId: 'listAlarmSwitches',
    summary:
      'Every kind of message of the alarm chat with its switch, who changed it last and when, in the order of the list; alarms.manage',
    response: alarmSwitchesSchema
  },
  setAlarmSwitch: {
    method: 'put',
    path: '/admin/alarm-switches/{kind}',
    operationId: 'setAlarmSwitch',
    summary:
      'Switches one kind of message of the alarm chat on or off, its beginning, its reminder and its end together, for the chat alone (the bell and the emails keep their own settings); alarms.manage, audited; 404 for a name that is not on the list',
    body: setAlarmSwitchSchema,
    response: alarmSwitchSchema
  },
  getSignUpStatus: {
    method: 'get',
    path: '/sign-up/status',
    operationId: 'getSignUpStatus',
    summary: 'Whether a new person may sign up now, by the switches of the sign-up',
    response: signUpStatusSchema
  },
  getContentAccess: {
    method: 'get',
    path: '/site/content',
    operationId: 'getContentAccess',
    summary:
      'The public content of the website that the person who asks may open: what is visible, and for an admin with content.preview what is hidden too; a hidden entry is not named to anyone else; never cached',
    response: contentAccessSchema
  },
  listContent: {
    method: 'get',
    path: '/admin/content',
    operationId: 'listContent',
    summary:
      'The catalog of the public content that can be hidden, each entry visible or hidden, with who changed it last and when; content.visibility or content.preview',
    response: contentStateListSchema
  },
  setContentVisibility: {
    method: 'put',
    path: '/admin/content/{key}',
    operationId: 'setContentVisibility',
    summary:
      'Makes an entry of the catalog visible to everyone or hides it, at once; content.visibility; 404 for a key that is not in the catalog',
    body: setContentVisibilitySchema,
    response: contentStateSchema
  },
  readSiteWords: {
    method: 'get',
    path: '/site/texts/{scope}',
    operationId: 'readSiteWords',
    summary:
      "The words of the website that an admin set, for a group: the texts, and for the landing page the questions and the testimonials (null: the ones the web app ships with); the social project's group is told only to those who may open that page, and is 404 to anyone else; never cached",
    response: siteWordsSchema
  },
  readSiteContent: {
    method: 'get',
    path: '/admin/site-content',
    operationId: 'readSiteContent',
    summary: 'The words of the website as an admin set them, every group, with the last change of each; content.manage',
    response: siteContentSchema
  },
  saveSiteTexts: {
    method: 'put',
    path: '/admin/site-content/texts/{scope}',
    operationId: 'saveSiteTexts',
    summary:
      'Replaces the texts of a group (landing or social-project) with the ones sent, by message key, each in one or more of the six languages (uk, en, ru, fr, de, pl); a text left out shows the shipped one, at once and with no deployment; content.manage; 404 for a group that is not one, 422 for a key that is not of the group',
    body: saveSiteTextsSchema,
    response: siteChangeSchema
  },
  saveSiteQuestions: {
    method: 'put',
    path: '/admin/site-content/questions',
    operationId: 'saveSiteQuestions',
    summary:
      'Replaces the questions and answers of the landing page; null brings back the ones the web app ships with; content.manage',
    body: siteQuestionsSchema,
    response: siteChangeSchema
  },
  saveSiteTestimonials: {
    method: 'put',
    path: '/admin/site-content/testimonials',
    operationId: 'saveSiteTestimonials',
    summary:
      'Replaces the testimonials of the landing page; null brings back the file the web app ships with, and a photo that no testimonial keeps any more is deleted; content.manage',
    body: siteTestimonialsSchema,
    response: siteChangeSchema
  },
  saveSiteSamples: {
    method: 'put',
    path: '/admin/site-content/samples',
    operationId: 'saveSiteSamples',
    summary:
      "Sets which of the landing page's samples written by hand (news, prices, tickets) are hidden, all of them if wanted; an empty list shows them all; content.manage",
    body: siteSamplesSchema,
    response: siteChangeSchema
  },
  uploadSitePhoto: {
    method: 'post',
    path: '/admin/site-content/photos',
    operationId: 'uploadSitePhoto',
    summary:
      "Keeps a JPEG of at most 64 kB, in base64, as a testimonial's photo, and answers its key, which a testimonial then names; content.manage; 422 image_refused, 503 files_unavailable",
    body: sitePhotoUploadSchema,
    response: sitePhotoSchema
  },
  getSitePhotoFile: {
    method: 'get',
    path: '/files/site/{name}',
    operationId: 'getSitePhotoFile',
    summary:
      "A testimonial's photo, with no sign-in (its name is not guessable); 404 for a name that is not `<id>.jpg` or a file that is not there, 503 files_unavailable",
    response: { file: SITE_PHOTO_CONTENT_TYPE }
  },
  readIntroVideos: {
    method: 'get',
    path: '/admin/site-content/videos',
    operationId: 'readIntroVideos',
    summary:
      'The intro videos of the landing page with the languages that show each, and whether the service keeps files at all; content.manage; never cached',
    response: adminIntroVideosSchema
  },
  uploadSiteVideoFile: {
    method: 'post',
    path: '/admin/site-content/video-files/{kind}',
    operationId: 'uploadSiteVideoFile',
    summary:
      'Keeps a file of an intro video, the raw bytes as the body, with its type as the Content-Type and its length as the Content-Length: a video (MP4 or WebM, up to 100 MB), its poster (a JPEG up to 512 kB) or subtitles (WebVTT up to 256 kB); the bytes are streamed to the storage and counted as they arrive, and a file is kept only when the whole of it came and its first bytes are those of its type; answers its key; content.manage; 411 length_required, 413 file_too_large, 422 file_refused, 400 upload_cut, 503 files_unavailable',
    upload: ['video/mp4', 'video/webm', 'image/jpeg', 'text/vtt'],
    response: siteVideoFileSchema
  },
  discardSiteVideoFile: {
    method: 'delete',
    path: '/admin/site-content/video-files/{name}',
    operationId: 'discardSiteVideoFile',
    summary:
      'Deletes an uploaded file that no video of the list names, which an admin who gave up the upload leaves behind; a file that a video names is refused; content.manage; 404 for a name that is not a file name, 409 video_in_use',
    response: adminIntroVideosSchema
  },
  createIntroVideo: {
    method: 'post',
    path: '/admin/site-content/videos',
    operationId: 'createIntroVideo',
    summary:
      'Adds a video to the list from the files that the uploads kept: it has no language yet, so the website shows no change until a language is ticked; answers the list; content.manage; 422 video_file_missing or too_many_videos',
    body: introVideoDraftSchema,
    response: adminIntroVideosSchema
  },
  saveIntroVideo: {
    method: 'put',
    path: '/admin/site-content/videos/{id}',
    operationId: 'saveIntroVideo',
    summary:
      'Replaces a video with the one sent (its name, files and subtitles; the languages that show it stay as they are, and are changed by the places): a file that no video names any more is deleted from the storage; answers the list; content.manage; 404 video_not_found, 409 version_conflict when the list changed since the revision that the body names, 422 video_file_missing',
    body: saveIntroVideoSchema,
    response: adminIntroVideosSchema
  },
  saveIntroVideoPlaces: {
    method: 'put',
    path: '/admin/site-content/video-places/{language}',
    operationId: 'saveIntroVideoPlaces',
    summary:
      'Sets what a language of the website shows (I-235): its shared video, which both devices show (none: the picture), another video for a computer or for a phone, and the player that is chosen for each device (none: the one chosen beforehand); a language that shows another shared video leaves the one that had it; answers the list; content.manage; 404 video_not_found, 409 version_conflict when the list changed since the revision that the body names, 422 when a language with no shared video names a video of its own',
    body: saveIntroPlacesSchema,
    response: adminIntroVideosSchema
  },
  deleteIntroVideo: {
    method: 'delete',
    path: '/admin/site-content/videos/{id}',
    operationId: 'deleteIntroVideo',
    summary:
      'Deletes a video: it leaves the website at once, its languages show the picture again, and its files are deleted from the storage; answers the list; content.manage; 404 video_not_found',
    response: adminIntroVideosSchema
  },
  getSiteVideoFile: {
    method: 'get',
    path: '/files/site-videos/{name}',
    operationId: 'getSiteVideoFile',
    summary:
      'A file of an intro video of the list (the video by ranges, the poster, the subtitles), with no sign-in, kept by browsers for good because a file has a new name at each upload; 404 for a name that no video of the list names, 416 for a range that is outside the file, 503 files_unavailable',
    response: { file: 'video/mp4' }
  },
  getMaintenance: {
    method: 'get',
    path: '/site/maintenance',
    operationId: 'getMaintenance',
    summary:
      'The maintenance mode: none, announced for a time (with when it starts and when it is expected to end), or on; open to everyone, never cached',
    response: maintenanceStateSchema
  },
  startMaintenance: {
    method: 'put',
    path: '/admin/maintenance',
    operationId: 'startMaintenance',
    summary:
      'Starts the maintenance at once, or announces it for a time to come, with an optional time of the expected end; the users are told; maintenance.manage; 409 while one is announced or on',
    body: startMaintenanceSchema,
    response: maintenanceStateSchema
  },
  endMaintenance: {
    method: 'delete',
    path: '/admin/maintenance',
    operationId: 'endMaintenance',
    summary:
      'Ends the maintenance that is on, or cancels the one that is announced; the users are told; maintenance.manage; 409 when there is none',
    response: maintenanceStateSchema
  },
  getLegalNotice: {
    method: 'get',
    path: '/legal',
    operationId: 'getLegalNotice',
    summary:
      'Who answers for the service, as the deployment sets it, and the versions of the terms of use and of the privacy policy in force; no owner while the details are not set',
    response: legalNoticeSchema
  },
  getLegalPage: {
    method: 'get',
    path: '/legal/{document}',
    operationId: 'getLegalPage',
    summary:
      'The version in force of a legal page (terms, privacy or cookies), with its text in each language that has one (Ukrainian and English always, the others where an admin wrote them); no text for the first version, which is the website’s content file; 404 for another page',
    response: legalPageSchema
  },
  signUp: {
    method: 'post',
    path: '/sign-up',
    operationId: 'signUp',
    summary:
      'Makes an account and sends the code that confirms its email; 403 sign_up_closed, 409 email_taken, 422 password_refused, 429 too_many_attempts, 503 identity_unavailable',
    body: signUpSchema,
    response: sentSchema
  },
  confirmSignUp: {
    method: 'post',
    path: '/sign-up/confirm',
    operationId: 'confirmSignUp',
    summary:
      "Confirms an account's email by its code; 422 code_refused, 429 too_many_attempts, 503 identity_unavailable",
    body: confirmSignUpSchema,
    response: confirmedSchema
  },
  resendConfirmation: {
    method: 'post',
    path: '/sign-up/resend',
    operationId: 'resendConfirmation',
    summary:
      'Sends a new code of the confirmation; the answer is the same for an unknown or a confirmed email; 429 too_many_attempts, 503 identity_unavailable',
    body: resendConfirmationSchema,
    response: sentSchema
  },
  forgotPassword: {
    method: 'post',
    path: '/password/forgot',
    operationId: 'forgotPassword',
    summary:
      'Sends the code that resets a password; the answer is the same for an unknown email; 429 too_many_attempts, 503 identity_unavailable',
    body: forgotPasswordSchema,
    response: sentSchema
  },
  resetPassword: {
    method: 'post',
    path: '/password/reset',
    operationId: 'resetPassword',
    summary:
      'Sets a new password with the code of the reset, and ends every session of the account; 422 code_refused or password_refused, 429 too_many_attempts, 503 identity_unavailable',
    body: resetPasswordSchema,
    response: changedSchema
  },
  signIn: {
    method: 'post',
    path: '/session',
    operationId: 'signIn',
    summary:
      "Signs in with an email and its password, and sets the session's cookie; a new person's account is made by the sign-up's switches, active or waiting; 401 sign_in_refused, 403 email_not_confirmed or sign_up_closed, 403 second_factor_needed with a cookie that completeSignIn goes on with, 429 too_many_attempts, 503 identity_unavailable",
    body: signInSchema,
    response: accountSchema
  },
  completeSignIn: {
    method: 'post',
    path: '/session/second-factor',
    operationId: 'completeSignIn',
    summary:
      "Goes on with a sign-in that waits for the code of the person's authenticator app, and sets the session's cookie; 401 sign_in_expired, 422 code_refused, 429 too_many_attempts, 503 identity_unavailable",
    body: authenticatorCodeSchema,
    response: accountSchema
  },
  getSignInMethods: {
    method: 'get',
    path: '/session/methods',
    operationId: 'getSignInMethods',
    summary:
      'The ways of signing in besides a password that this environment has, for the buttons of the account pages',
    response: signInMethodsSchema
  },
  startGoogleSignIn: {
    method: 'get',
    path: '/session/google',
    operationId: 'startGoogleSignIn',
    summary:
      "Sends the browser to Google through the user pool; the query's `locale` (uk, en) and `next` (a path of the site) are where it comes back to, and `link=true` links Google to the signed-in account in place of signing in; 404 when the environment has no Google sign-in",
    response: { redirect: true }
  },
  finishGoogleSignIn: {
    method: 'get',
    path: '/session/google/callback',
    operationId: 'finishGoogleSignIn',
    summary:
      "Where the user pool sends the browser back: sets the session's cookie and goes on to the cabinet, or to the sign-in page with the notice google-failed or google-unlinked; a linking goes back to the security page with google-linked, google-other-account or google-link-failed",
    response: { redirect: true }
  },
  signOut: {
    method: 'delete',
    path: '/session',
    operationId: 'signOut',
    summary: "Ends the request's session, if it has one, and clears its cookie",
    response: signedOutSchema
  },
  getAccount: {
    method: 'get',
    path: '/account',
    operationId: 'getAccount',
    summary: "The signed-in user's record",
    response: accountSchema
  },
  getLegalAcceptance: {
    method: 'get',
    path: '/account/legal',
    operationId: 'getLegalAcceptance',
    summary: 'Whether the signed-in user accepted the versions in force of the terms of use and of the privacy policy',
    response: legalAcceptanceSchema
  },
  acceptLegal: {
    method: 'post',
    path: '/account/legal',
    operationId: 'acceptLegal',
    summary:
      'Accepts the versions in force of the terms of use and of the privacy policy, which the user was shown, with no body; 403 legal_not_published while the owner is not named',
    response: legalAcceptanceSchema
  },
  updateAccount: {
    method: 'patch',
    path: '/account',
    operationId: 'updateAccount',
    summary:
      "Changes the signed-in user's name (an empty one clears it), language or time zone; a new language is written to the identity provider first; 429 too_many_attempts, 503 identity_unavailable",
    body: updateAccountSchema,
    response: accountSchema
  },
  changeEmail: {
    method: 'post',
    path: '/account/email',
    operationId: 'changeEmail',
    summary:
      "Asks the identity provider to send a code to a new email, given the account's password; the old one stays until the new one is confirmed; 409 email_taken, 422 current_password_refused, 429 too_many_attempts, 503 identity_unavailable",
    body: changeEmailSchema,
    response: sentSchema
  },
  confirmEmailChange: {
    method: 'post',
    path: '/account/email/confirm',
    operationId: 'confirmEmailChange',
    summary:
      'Confirms the new email by its code and keeps the one the identity provider has now; 409 email_taken, 422 code_refused, 429 too_many_attempts, 503 identity_unavailable',
    body: confirmEmailChangeSchema,
    response: accountSchema
  },
  exportAccountData: {
    method: 'get',
    path: '/account/export',
    operationId: 'exportAccountData',
    summary:
      "The signed-in user's data as a JSON file (profile, bots with every version, runs, posts, deliveries, library entries; never a key or a token), made when asked and kept nowhere; allowed to a waiting account and to one being deleted",
    response: { file: 'application/json' }
  },
  requestAccountDeletion: {
    method: 'post',
    path: '/account/deletion',
    operationId: 'requestAccountDeletion',
    summary:
      "Asks for the deletion of the signed-in user's account: its bots are paused at once, its sessions end and its cookie is cleared, and its data is erased in 30 days unless it is kept; an account with a password gives it; asking again changes nothing; 422 current_password_refused, 429 too_many_attempts, 503 identity_unavailable",
    body: requestDeletionSchema,
    response: accountDeletionSchema
  },
  cancelAccountDeletion: {
    method: 'delete',
    path: '/account/deletion',
    operationId: 'cancelAccountDeletion',
    summary:
      'Keeps the account: the deletion is cancelled and the account works again, its bots still paused; allowed to an account being deleted; 409 account_deleting once its 30 days have passed',
    response: accountSchema
  },
  listSessions: {
    method: 'get',
    path: '/account/sessions',
    operationId: 'listSessions',
    summary: "The signed-in user's sessions that have not ended, the last used first, the request's own marked",
    response: activeSessionsSchema
  },
  endSession: {
    method: 'delete',
    path: '/account/sessions/{sessionId}',
    operationId: 'endSession',
    summary:
      "Signs one session of the signed-in user out, its tokens revoked; the request's own clears its cookie too; 404 for a session that is not the user's",
    response: signedOutSchema
  },
  endAllSessions: {
    method: 'delete',
    path: '/account/sessions',
    operationId: 'endAllSessions',
    summary:
      "Signs every session of the signed-in user out, this one too, their tokens revoked, and clears the session's cookie",
    response: signedOutSchema
  },
  getAccountSecurity: {
    method: 'get',
    path: '/account/security',
    operationId: 'getAccountSecurity',
    summary:
      'How the signed-in user signs in: whether the account has a password, Google and an authenticator app; 429 too_many_attempts, 503 identity_unavailable',
    response: accountSecuritySchema
  },
  startAuthenticator: {
    method: 'post',
    path: '/account/authenticator',
    operationId: 'startAuthenticator',
    summary:
      "Gives the secret of a new authenticator app, given the account's password; no sign-in asks for its code until confirmAuthenticator; 422 current_password_refused, 429 too_many_attempts, 503 identity_unavailable",
    body: passwordProofSchema,
    response: authenticatorSecretSchema
  },
  confirmAuthenticator: {
    method: 'post',
    path: '/account/authenticator/confirm',
    operationId: 'confirmAuthenticator',
    summary:
      'Turns the multi-factor sign-in on with the first code of the authenticator app; 422 code_refused, 429 too_many_attempts, 503 identity_unavailable',
    body: authenticatorCodeSchema,
    response: changedSchema
  },
  turnOffAuthenticator: {
    method: 'post',
    path: '/account/authenticator/off',
    operationId: 'turnOffAuthenticator',
    summary:
      "Turns the multi-factor sign-in off, given the account's password; 422 current_password_refused, 429 too_many_attempts, 503 identity_unavailable",
    body: passwordProofSchema,
    response: changedSchema
  },
  addPassword: {
    method: 'post',
    path: '/account/sign-in-methods/password',
    operationId: 'addPassword',
    summary:
      "Adds a password to an account made with Google, after a new sign-in with it in this session (`startGoogleSignIn` with `confirm=true`) a few minutes ago at most; ends the account's other sessions and sets a new session's cookie; 403 google_confirmation_needed, 409 password_exists, 422 password_refused, 429 too_many_attempts, 503 identity_unavailable",
    body: addPasswordSchema,
    response: changedSchema
  },
  unlinkGoogle: {
    method: 'delete',
    path: '/account/sign-in-methods/google',
    operationId: 'unlinkGoogle',
    summary:
      "Turns Google off for the signed-in user's account and ends its other sessions; 409 last_sign_in_method for an account with no password, 429 too_many_attempts, 503 identity_unavailable",
    response: changedSchema
  },
  changePassword: {
    method: 'post',
    path: '/account/password',
    operationId: 'changePassword',
    summary:
      "Changes the password of the signed-in user, and ends the account's other sessions; 422 current_password_refused or password_refused, 429 too_many_attempts, 503 identity_unavailable",
    body: changePasswordSchema,
    response: changedSchema
  },
  setAvatar: {
    method: 'put',
    path: '/account/avatar',
    operationId: 'setAvatar',
    summary:
      'Keeps a JPEG of at most 64 kB, in base64, as the avatar of the signed-in user, and removes the one before it; 422 image_refused, 503 files_unavailable',
    body: avatarSchema,
    response: accountSchema
  },
  deleteAvatar: {
    method: 'delete',
    path: '/account/avatar',
    operationId: 'deleteAvatar',
    summary: "Removes the signed-in user's avatar",
    response: accountSchema
  },
  getAvatarFile: {
    method: 'get',
    path: '/files/avatars/{name}',
    operationId: 'getAvatarFile',
    summary:
      "A user's avatar, with no sign-in (its name is not guessable); 404 for a name that is not `<id>.jpg` or a file that is not there, 503 files_unavailable",
    response: { file: AVATAR_CONTENT_TYPE }
  },
  listPlans: {
    method: 'get',
    path: '/plans',
    operationId: 'listPlans',
    summary:
      'The plans the service shows, in the order an admin set, with the name, the limits and the price of a month and of a year of each; a plan an admin hid is left out; open to everyone (tasks 14.7, 17.2)',
    response: plansSchema
  },
  getLimits: {
    method: 'get',
    path: '/account/limits',
    operationId: 'getLimits',
    summary:
      "The signed-in user's limits (their plan's, raised where an admin raised them) with the bots they use and the runs of the last 24 hours used and left",
    response: usageSchema
  },
  listBots: {
    method: 'get',
    path: '/bots',
    operationId: 'listBots',
    summary: "The signed-in user's bots",
    response: botListSchema
  },
  createBot: {
    method: 'post',
    path: '/bots',
    operationId: 'createBot',
    summary:
      "Creates a bot of the signed-in user; its language and time zone default to the user's; 403 bot_limit, topic_limit, fixed_item_limit or retention_limit when the plan refuses it",
    body: createBotSchema,
    response: botSchema
  },
  getBot: {
    method: 'get',
    path: '/bots/{botId}',
    operationId: 'getBot',
    summary: 'A bot of the signed-in user with its configuration; 404 for a bot of another user',
    response: botSchema
  },
  updateBot: {
    method: 'put',
    path: '/bots/{botId}',
    operationId: 'updateBot',
    summary:
      'Saves a new version of a bot over the version given, and its name when one is given; 409 when that version is not the latest; 403 topic_limit, fixed_item_limit or retention_limit when the plan refuses it; 422 feed_not_https for a feed address over HTTP that it adds',
    body: updateBotSchema,
    response: botSchema
  },
  getBotDraft: {
    method: 'get',
    path: '/bots/{botId}/draft',
    operationId: 'getBotDraft',
    summary:
      "The draft of a bot's settings with the live settings and the ones the draft was made over, which what differs is told from (task 21.15); the draft is null while the bot has none; 404 for a bot of another user",
    response: botDraftSchema
  },
  saveBotDraft: {
    method: 'put',
    path: '/bots/{botId}/draft',
    operationId: 'saveBotDraft',
    summary:
      'Saves the draft of a bot: the first save over the live version given, a later one over the draft revision given, and a version or a revision that is not the newest is refused with 409 version_conflict or draft_stale; nothing of the plan is checked until it is published, and the channels with their modes are not part of it',
    body: saveDraftSchema,
    response: botDraftSchema
  },
  publishBotDraft: {
    method: 'post',
    path: '/bots/{botId}/draft/publish',
    operationId: 'publishBotDraft',
    summary:
      "Makes the draft the next version of the bot by the check a save passes, the plan's limits too; 404 no_draft, 409 draft_stale when the draft was saved meanwhile, 409 draft_behind when the live settings were saved since the draft was made and overwrite is not true, 403 and 422 as a save",
    body: publishDraftSchema,
    response: botSchema
  },
  discardBotDraft: {
    method: 'delete',
    path: '/bots/{botId}/draft',
    operationId: 'discardBotDraft',
    summary: 'Discards the draft of a bot; the live settings stay as they are; 404 for a bot of another user',
    response: deletedSchema
  },
  previewPost: {
    method: 'post',
    path: '/post-previews',
    operationId: 'previewPost',
    summary:
      'The messages a channel would get of a post with sample items, written by a template that need not be saved; 400 when a line is too long for a message',
    body: postPreviewRequestSchema,
    response: postPreviewSchema
  },
  renameBot: {
    method: 'patch',
    path: '/bots/{botId}',
    operationId: 'renameBot',
    summary: 'Renames a bot of the signed-in user; its configuration and version stay as they are',
    body: botNameSchema,
    response: botSchema
  },
  duplicateBot: {
    method: 'post',
    path: '/bots/{botId}/duplicate',
    operationId: 'duplicateBot',
    summary:
      'Makes a copy of a bot under the name given: the same configuration, no destination token, runs or posts; 403 bot_limit, topic_limit, fixed_item_limit or retention_limit when the plan refuses it, 404 for a bot of another user',
    body: botNameSchema,
    response: botSchema
  },
  deleteBot: {
    method: 'delete',
    path: '/bots/{botId}',
    operationId: 'deleteBot',
    summary: 'Deletes a bot of the signed-in user',
    response: deletedSchema
  },
  pauseBot: {
    method: 'post',
    path: '/bots/{botId}/pause',
    operationId: 'pauseBot',
    summary: 'Pauses a bot: its schedule stops until it is resumed',
    response: botSchema
  },
  resumeBot: {
    method: 'post',
    path: '/bots/{botId}/resume',
    operationId: 'resumeBot',
    summary: 'Resumes a paused bot and its schedule',
    response: botSchema
  },
  searchNotifications: {
    method: 'post',
    path: '/notifications/search',
    operationId: 'searchNotifications',
    summary: "The signed-in user's notifications, the newest first, a page at a time, with how many are unread",
    body: notificationSearchSchema,
    response: notificationListSchema
  },
  readNotification: {
    method: 'post',
    path: '/notifications/{notificationId}/read',
    operationId: 'readNotification',
    summary: "Marks one of the user's notifications read; 404 for one that is not theirs",
    response: notificationsReadSchema
  },
  readAllNotifications: {
    method: 'post',
    path: '/notifications/read-all',
    operationId: 'readAllNotifications',
    summary: "Marks all the user's notifications read",
    response: notificationsReadSchema
  },
  getNotificationSettings: {
    method: 'get',
    path: '/notifications/settings',
    operationId: 'getNotificationSettings',
    summary:
      "What the signed-in user chose to be told, by group and by event, for the website and for the email apart; the admins' events only for an admin",
    response: notificationSettingsSchema
  },
  chooseNotification: {
    method: 'put',
    path: '/notifications/settings',
    operationId: 'chooseNotification',
    summary:
      'Switches a group, or one event of it, on or off for the website or for the email, and answers with the settings; a group clears the choices of its events; 422 notification_locked for an event that cannot be switched off, or a group of them alone',
    body: chooseNotificationSchema,
    response: notificationSettingsSchema
  },
  listAdminBotGuests: {
    method: 'get',
    path: '/admin/bots/{botId}/guests',
    operationId: 'listAdminBotGuests',
    summary:
      'The guests of a bot, by name and address, with the access of each and whether it rests; bots.view (task 22.5)',
    response: adminGuestListSchema
  },
  endAdminBotGuest: {
    method: 'delete',
    path: '/admin/bots/{botId}/guests/{userId}',
    operationId: 'endAdminBotGuest',
    summary:
      'Ends the access of a guest of a bot, and tells the guest, as the owner would; bots.manage, audited; 404 for a user who is no guest of the bot (task 22.5)',
    response: adminGuestEndedSchema
  },
  listAdminSharedBots: {
    method: 'get',
    path: '/admin/users/{userId}/shared-bots',
    operationId: 'listAdminSharedBots',
    summary:
      'The bots that other users shared with the user, with the access and whether it rests; users.view (task 22.5)',
    response: adminSharedBotListSchema
  },
  getSharedBotNotices: {
    method: 'get',
    path: '/notifications/shared-bots',
    operationId: 'getSharedBotNotices',
    summary:
      'The bots that are shared with the signed-in user as an editor, and whether they are told what goes wrong with each; it is off at first (task 22.5)',
    response: sharedBotNoticesSchema
  },
  chooseSharedBotNotice: {
    method: 'put',
    path: '/notifications/shared-bots/{sharedBotId}',
    operationId: 'chooseSharedBotNotice',
    summary:
      'Switches on or off, for one bot shared with the signed-in user as an editor, that they are told what goes wrong with it, by their own choices of channels; 404 for a bot they are no editor of (task 22.5)',
    body: chooseSharedBotNoticeSchema,
    response: sharedBotNoticeSchema
  },
  unsubscribeFromNotifications: {
    method: 'post',
    path: '/notifications/unsubscribe',
    operationId: 'unsubscribeFromNotifications',
    summary:
      "Switches off the emails of the group that the token of an email's link names, for the user it names, with no session: the token is the proof, and only the service can make one; 404 for a token that does not open. A mail program's one-click unsubscribe posts the token in the address, the page in the body",
    body: unsubscribeSchema,
    response: unsubscribedSchema
  },
  searchEmailLog: {
    method: 'post',
    path: '/admin/emails/search',
    operationId: 'searchEmailLog',
    summary:
      'The emails the service sent, the newest first, a page at a time, with their bounces and complaints, by a status; no address and no text (permission emails.view)',
    body: emailLogSearchSchema,
    response: emailLogListSchema
  },
  getEmailCount: {
    method: 'get',
    path: '/admin/emails/count',
    operationId: 'getEmailCount',
    summary:
      "The emails given to the provider in this month and the twelve before, by kind, with what bounced or was complained of, the provider's name and an estimate of the cost; kept as sums by day with no person in them (permission emails.view)",
    response: emailCountSchema
  },
  getEmailKinds: {
    method: 'get',
    path: '/admin/emails/kinds',
    operationId: 'getEmailKinds',
    summary:
      'The kinds of email in their groups (to every user, to one person, always sent), the switch of the first two, and the price and the warning of the count (permission emails.manage)',
    response: emailKindsSchema
  },
  setEmailSwitch: {
    method: 'put',
    path: '/admin/emails/switches/{group}',
    operationId: 'setEmailSwitch',
    summary:
      'Switches the emails of a group (everyone or one) on or off: a kind that is off is sent to nobody, whatever a person chose, and the website keeps its notification; 404 for another group (permission emails.manage, audited)',
    body: setEmailSwitchSchema,
    response: emailSwitchSchema
  },
  setEmailSettings: {
    method: 'put',
    path: '/admin/emails/settings',
    operationId: 'setEmailSettings',
    summary:
      'Sets the price of 1,000 emails that the estimate uses, the number of the month at which the admins are warned, and whether the user pool sends the codes through SES (permission emails.manage, audited)',
    body: setEmailSettingsSchema,
    response: emailSettingsSchema
  },
  getEmailSending: {
    method: 'get',
    path: '/admin/emails/sending',
    operationId: 'getEmailSending',
    summary:
      'What the box "Also by email" of a sending to every user shows: its value from the switch, how many people it would reach and the emails of the month (permission notices.send, maintenance.manage or legal.manage)',
    response: emailSendingSchema
  },
  getNoticeAudience: {
    method: 'get',
    path: '/admin/notices/audience',
    operationId: 'getNoticeAudience',
    summary: 'How many people a notice to every user reaches now: the active accounts (permission notices.send)',
    response: noticeAudienceSchema
  },
  sendNotice: {
    method: 'post',
    path: '/admin/notices',
    operationId: 'sendNotice',
    summary:
      "Sends a notice, a text in each language, to every active account, in the website's list and by email, as each person chose; the id the page made for the notice sends it once, however often it is posted (permission notices.send, audited)",
    body: sendNoticeSchema,
    response: noticeSentSchema
  },
  startRun: {
    method: 'post',
    path: '/bots/{botId}/runs',
    operationId: 'startRun',
    summary:
      'Runs a bot now; 429 run_limit when the runs of 24 hours are used up, 409 run_in_progress or preview_in_progress; a paused bot runs too, and stays paused',
    response: runSchema
  },
  previewRun: {
    method: 'post',
    path: '/bots/{botId}/runs/preview',
    operationId: 'previewRun',
    summary:
      'Writes the posts of a bot without publishing them; counted as a run, and refused as startRun is; it takes the draft of the bot where there is one, unless the live settings are asked for',
    body: trySettingsChoiceSchema,
    response: runSchema
  },
  postTestToChannel: {
    method: 'post',
    path: '/bots/{botId}/destinations/{destinationId}/test-post',
    operationId: 'postTestToChannel',
    summary:
      "Sends a post to one channel of a bot that is not off, as a run on the user's own key that takes no item and counts among the runs of 24 hours; it is written by the draft of the bot where there is one, unless the live settings are asked for; 404, 409 channel_off, run_in_progress or preview_in_progress, 429 run_limit",
    body: trySettingsChoiceSchema,
    response: runSchema
  },
  readTestPostReaders: {
    method: 'get',
    path: '/bots/{botId}/destinations/{destinationId}/test-post',
    operationId: 'readTestPostReaders',
    summary:
      'How many readers the test post of a digest in test mode reaches besides its owner, a number and never who (I-238); for whoever may press the button: none where it would reach no reader; 404',
    response: testPostReadersSchema
  },
  getTestMode: {
    method: 'get',
    path: '/test-mode',
    operationId: 'getTestMode',
    summary:
      'Whether the signed-in user may run a test, what is left of the limits, and whether the service has room now',
    response: testModeSchema
  },
  answerTestResidence: {
    method: 'put',
    path: '/test-mode/residence',
    operationId: 'answerTestResidence',
    summary: 'Keeps whether the user lives outside the European Economic Area, Switzerland and the United Kingdom',
    body: testResidenceSchema,
    response: testModeSchema
  },
  waitForTest: {
    method: 'post',
    path: '/test-mode/wait',
    operationId: 'waitForTest',
    summary: 'Asks to be told by email, once, when a test is possible',
    response: testModeSchema
  },
  markSetupStep: {
    method: 'post',
    path: '/test-mode/setup-marks',
    operationId: 'markSetupStep',
    summary: 'Keeps that the signed-in user reached a step of the first setup, with its time, once',
    body: setupMarkSchema,
    response: setupMarkedSchema
  },
  createBotIdea: {
    method: 'post',
    path: '/bot-ideas',
    operationId: 'createBotIdea',
    summary:
      "Asks the model for a bot from one sentence, on the user's own key or on the service's for a test; 422 sentence_limit for a sentence longer than the user's limit, 429 ideas_used, and where the service's key is spent 403 test_residence_needed, test_region or test_closed, 503 test_busy",
    body: createBotIdeaSchema,
    response: botIdeaSchema
  },
  getIdeaAllowance: {
    method: 'get',
    path: '/bot-ideas/allowance',
    operationId: 'getIdeaAllowance',
    summary:
      "How many bots from a sentence the user has left in their window of 24 hours, of how many, when all of them are back, and whether the service's own are used up for them",
    response: ideaAllowanceSchema
  },
  getBotIdea: {
    method: 'get',
    path: '/bot-ideas/{ideaId}',
    operationId: 'getBotIdea',
    summary: 'What has become of an idea: thinking, a proposal, a question back, a refusal or a failure',
    response: botIdeaSchema
  },
  getReportAllowance: {
    method: 'get',
    path: '/support/reports/allowance',
    operationId: 'getReportAllowance',
    summary:
      'How many new reports the signed-in user has left in their window of 24 hours, of how many, and whether pictures can be kept (the file storage is set)',
    response: reportAllowanceSchema
  },
  createReport: {
    method: 'post',
    path: '/support/reports',
    operationId: 'createReport',
    summary:
      "Sends a report of the signed-in user to the admins of support: its kind, its text, up to three JPEGs and the context the form listed (the page as a path, the browser, the user's own bot and run); the text is never logged; 422 report_secret for a text that looks like a key or a token, 422 image_refused for a picture that is no JPEG of an avatar's size, 429 reports_used for the 10 of a day, 503 files_unavailable for pictures where no file storage is set",
    body: createReportSchema,
    response: reportSchema
  },
  listReports: {
    method: 'get',
    path: '/support/reports',
    operationId: 'listReports',
    summary: "The signed-in user's own reports, the last changed first; never another user's",
    response: reportListSchema
  },
  getReport: {
    method: 'get',
    path: '/support/reports/{reportId}',
    operationId: 'getReport',
    summary:
      "One of the signed-in user's reports with its conversation; 404 for a report that is another user's, as for one that does not exist",
    response: reportSchema
  },
  createReportMessage: {
    method: 'post',
    path: '/support/reports/{reportId}/messages',
    operationId: 'createReportMessage',
    summary:
      "One more message of the signed-in user to their report, with up to three pictures; a closed report is opened again by it within 14 days of its closing; 404 for a report that is not the user's, 409 report_closed after the 14 days, 422 report_secret or image_refused, 429 report_messages_used, 503 files_unavailable",
    body: createReportMessageSchema,
    response: reportSchema
  },
  getReportPicture: {
    method: 'get',
    path: '/files/support/{name}',
    operationId: 'getReportPicture',
    summary:
      "A picture of a report's message, only to the user of the report and to an admin who holds support.view or support.manage with the second factor (`private, no-store`); 404 for a name that is not `<id>.jpg`, a file that is not there, or a picture that the person may not read (as for a file that does not exist), 503 files_unavailable",
    response: { file: AVATAR_CONTENT_TYPE }
  },
  searchSupportReports: {
    method: 'post',
    path: '/admin/support/reports/search',
    operationId: 'searchSupportReports',
    summary:
      "The users' reports for the admins' board, the last changed first, filtered by a status and a kind, at most 100, each with the account that sent it; support.view or support.manage, 403 without them",
    body: supportReportFilterSchema,
    response: supportReportListSchema
  },
  getSupportReport: {
    method: 'get',
    path: '/admin/support/reports/{reportId}',
    operationId: 'getSupportReport',
    summary:
      'One report with its whole conversation, its pictures, its page, browser, bot and run and the account that sent it; support.view or support.manage, 403 without them, 404 for no such report',
    response: supportReportSchema
  },
  answerSupportReport: {
    method: 'post',
    path: '/admin/support/reports/{reportId}/messages',
    operationId: 'answerSupportReport',
    summary:
      "Answers a report in the name of the service's support, never of an admin, and sets a status with the answer when one is given (the user is told once, in the app and by email): the text is never logged, and the audit entry names the report only; support.manage, audited; 422 report_secret for a text that looks like a key or a token, 404 for no such report",
    body: answerReportSchema,
    response: supportReportSchema
  },
  setSupportReportStatus: {
    method: 'put',
    path: '/admin/support/reports/{reportId}/status',
    operationId: 'setSupportReportStatus',
    summary:
      "Sets the status of a report: new, in progress, resolved or won't fix (a closed one takes the time of its closing, which the user's 14 days count from); support.manage, audited; 404 for no such report",
    body: setReportStatusSchema,
    response: supportReportSchema
  },
  searchSupportIncidents: {
    method: 'post',
    path: '/admin/support/incidents/search',
    operationId: 'searchSupportIncidents',
    summary:
      "The incidents for the admins' board, the last seen first, filtered by a status and a severity, at most 100; support.view or support.manage, 403 without them",
    body: supportIncidentFilterSchema,
    response: supportIncidentListSchema
  },
  getSupportIncident: {
    method: 'get',
    path: '/admin/support/incidents/{incidentId}',
    operationId: 'getSupportIncident',
    summary:
      'One incident with its counter, its severity, the id of its event at Sentry and the users and bots it hit (at most 50); support.view or support.manage, 403 without them, 404 for no such incident',
    response: supportIncidentSchema
  },
  setSupportIncidentSeverity: {
    method: 'put',
    path: '/admin/support/incidents/{incidentId}/severity',
    operationId: 'setSupportIncidentSeverity',
    summary:
      'Sets the severity of an incident by hand; the rules leave it alone from then on (the language model never sets it); support.manage, audited; 404 for no such incident',
    body: setIncidentSeveritySchema,
    response: supportIncidentSchema
  },
  getIncidentCleanup: {
    method: 'get',
    path: '/admin/support/cleanup',
    operationId: 'getIncidentCleanup',
    summary:
      'The clean-up of the closed incidents: whether it is on, and after how many days of their end; support.view or support.manage',
    response: incidentCleanupSchema
  },
  setIncidentCleanup: {
    method: 'put',
    path: '/admin/support/cleanup',
    operationId: 'setIncidentCleanup',
    summary:
      'Switches the clean-up of the closed incidents on or off and sets its days (1 to 3650); off, every incident is kept; an open one is never deleted; support.manage, audited',
    body: incidentCleanupSchema,
    response: incidentCleanupSchema
  },
  startTestRun: {
    method: 'post',
    path: '/bots/{botId}/runs/test',
    operationId: 'startTestRun',
    summary:
      "Runs a bot on the service's keys: no key or channel needed, nothing sent to a channel, limits of its own; 403 test_residence_needed or test_region, 429 test_runs_used, test_runs_today, test_address_used or test_judgements_used, 403 test_closed, 422 test_topic_refused, 503 test_busy",
    body: startTestRunSchema,
    response: runSchema
  },
  getTestRefusal: {
    method: 'get',
    path: '/bots/{botId}/test-refusal',
    operationId: 'getTestRefusal',
    summary: "Whether the bot's topics, as they are now, are refused by the test mode, and which and why",
    response: testRefusalSchema
  },
  reportTestRefusal: {
    method: 'post',
    path: '/bots/{botId}/test-refusal/report',
    operationId: 'reportTestRefusal',
    summary: 'Reports the refusal of the topics of the bot as a wrong one, for the admins to see',
    response: testRefusalSchema
  },
  getTestPost: {
    method: 'get',
    path: '/bots/{botId}/runs/{runId}/test-post',
    operationId: 'getTestPost',
    summary: "Whether a test run's post was sent to the user's private chat, and whether a chat is joined",
    response: testPostStatusSchema
  },
  sendTestPost: {
    method: 'post',
    path: '/bots/{botId}/runs/{runId}/test-post',
    operationId: 'sendTestPost',
    summary: 'Sends the post of a test run that is ready to the joined chat; no new run; 409 telegram_not_joined',
    response: queuedSchema
  },
  listLibrary: {
    method: 'get',
    path: '/library',
    operationId: 'listLibrary',
    summary:
      'The sources and outlets of the library that the signed-in user may see: their own and those suggested to every bot, with their tags; never who added one',
    response: librarySchema
  },
  listBotSources: {
    method: 'get',
    path: '/bots/{botId}/sources',
    operationId: 'listBotSources',
    summary:
      "What a bot takes from the library: the feeds of its configuration and the sites of its set; 404 for another user's bot",
    response: botSourceListSchema
  },
  searchBotVersions: {
    method: 'post',
    path: '/bots/{botId}/versions/search',
    operationId: 'searchBotVersions',
    summary:
      "A page of the versions of a bot's settings, the newest first, each with who made it, whether the change was automatic and the places it changed (I-204); the settings that a test run took from a draft are none of them; 404 for another user's bot, and for every user's while the history is closed to users (`BOT_HISTORY_FOR_USERS`, I-222)",
    body: botVersionSearchSchema,
    response: botVersionPageSchema
  },
  getBotVersion: {
    method: 'get',
    path: '/bots/{botId}/versions/{version}',
    operationId: 'getBotVersion',
    summary:
      "One version of a bot's settings opened to what each place that it changed was before it and is after it, and the sites that it added and took away with the run that found each; no value of a secret, a token or a key is in it (I-204); 404 for another user's bot or a version it has not, and for every user's while the history is closed to users (`BOT_HISTORY_FOR_USERS`, I-222)",
    response: botVersionDetailSchema
  },
  listAutomaticSources: {
    method: 'get',
    path: '/bots/{botId}/sources/automatic',
    operationId: 'listAutomaticSources',
    summary:
      "The newest versions of a bot that the service made by itself because its runs found sites, or lost them with an erased run, each with the sites and the run that found them; 404 for another user's bot (I-202)",
    response: automaticSourcesSchema
  },
  listDraftSources: {
    method: 'get',
    path: '/bots/{botId}/draft/sources',
    operationId: 'listDraftSources',
    summary:
      "What the draft of a bot takes from the library: the feeds of the draft and the sites of the bot's set; 404 for another user's bot",
    response: botSourceListSchema
  },
  addDraftSource: {
    method: 'post',
    path: '/bots/{botId}/draft/sources',
    operationId: 'addDraftSource',
    summary:
      "Adds a source of the library, or one of the user's own, to the draft of a bot, which is made when the bot has none; a feed is saved in the draft, a site in the bot's set at once; errors as addBotSource",
    body: addBotSourceSchema,
    response: botSourceListSchema
  },
  removeDraftSource: {
    method: 'post',
    path: '/bots/{botId}/draft/sources/removals',
    operationId: 'removeDraftSource',
    summary:
      "Takes a source from the draft of a bot, which is made when the bot has none; a feed leaves in the draft, a site from the bot's set at once",
    body: removeBotSourceSchema,
    response: botSourceListSchema
  },
  markDraftSource: {
    method: 'post',
    path: '/bots/{botId}/draft/sources/marks',
    operationId: 'markDraftSource',
    summary:
      'Switches the mark "Private" of a source of the draft of a bot on or off (I-197); the mark is the bot\'s own, not a part of the draft; errors as markBotSource',
    body: markBotSourceSchema,
    response: botSourceListSchema
  },
  markBotSource: {
    method: 'post',
    path: '/bots/{botId}/sources/marks',
    operationId: 'markBotSource',
    summary:
      'Switches the mark "Private" of a source of a bot on or off, on a public bot too (I-197): a private source is not on the public page, not copied and not counted, and the bot reads it as before; one that the user added joins the library again when it is switched off, anonymously and for a review; 404 for another user\'s bot or a source it does not take',
    body: markBotSourceSchema,
    response: botSourceListSchema
  },
  addBotSource: {
    method: 'post',
    path: '/bots/{botId}/sources',
    operationId: 'addBotSource',
    summary:
      "Adds a source of the library to a bot, or one of the user's own, which joins the library (private or shared); a feed is saved in a new version of the bot; 404 for another user's bot or private source, 409 when the bot was saved meanwhile, 422 source_address or feed_site_taken",
    body: addBotSourceSchema,
    response: botSourceListSchema
  },
  removeBotSource: {
    method: 'post',
    path: '/bots/{botId}/sources/removals',
    operationId: 'removeBotSource',
    summary:
      "Takes a source from a bot; the library keeps it; a feed leaves in a new version of the bot; 404 for another user's bot, 409 when the bot was saved meanwhile",
    body: removeBotSourceSchema,
    response: botSourceListSchema
  },
  listRuns: {
    method: 'get',
    path: '/bots/{botId}/runs',
    operationId: 'listRuns',
    summary: "A bot's newest runs, with each stage's state",
    response: runListSchema
  },
  getRun: {
    method: 'get',
    path: '/bots/{botId}/runs/{runId}',
    operationId: 'getRun',
    summary: "A run with its breakdown and its posts; 404 for another user's bot or run",
    response: runDetailSchema
  },
  botStatistics: {
    method: 'get',
    path: '/bots/{botId}/statistics',
    operationId: 'botStatistics',
    summary:
      "The news found and taken and the posts published, rejected and deleted of a bot, today and over 7 and 30 days, and by channel; 404 for another user's bot",
    response: botStatisticsSchema
  },
  resendRun: {
    method: 'post',
    path: '/bots/{botId}/runs/{runId}/resend',
    operationId: 'resendRun',
    summary: "Sends again the messages of a run's posts that reached no destination; the runner does it",
    response: queuedSchema
  },
  publishReview: {
    method: 'post',
    path: '/bots/{botId}/runs/{runId}/review/publish',
    operationId: 'publishReview',
    summary:
      "Publishes the post that waits for review, with the text the user left, once; the runner sends it to the channels that are live now; 404 for another user's bot or run, 409 review_decided (published, discarded or expired already) or review_no_live_channel, 422 review_edit_refused",
    body: publishReviewSchema,
    response: queuedSchema
  },
  previewReview: {
    method: 'post',
    path: '/bots/{botId}/runs/{runId}/review/preview',
    operationId: 'previewReview',
    summary:
      'The messages each channel would get of the post that waits for review with the text the user has left so far, checked as a publish checks it; changes nothing; 404, 409 review_decided, 422 review_edit_refused',
    body: publishReviewSchema,
    response: reviewPreviewSchema
  },
  discardReview: {
    method: 'post',
    path: '/bots/{botId}/runs/{runId}/review/discard',
    operationId: 'discardReview',
    summary:
      "Discards the post that waits for review: it is in no channel, and its items stay taken; 404 for another user's bot or run, 409 review_decided",
    response: runSchema
  },
  takeDownRun: {
    method: 'post',
    path: '/bots/{botId}/runs/{runId}/take-down',
    operationId: 'takeDownRun',
    summary: "Deletes a run's posts from their channels; the runner does it",
    response: queuedSchema
  },
  addDestination: {
    method: 'post',
    path: '/bots/{botId}/destinations',
    operationId: 'addDestination',
    summary:
      "Adds a channel to a bot as a new version of its configuration, with its Telegram token, once Telegram says the token's bot may post and delete there; 409 version_conflict, 422 secret_refused or channel_*, 503 telegram_unavailable",
    body: addDestinationSchema,
    response: botSchema
  },
  listBotInvitations: {
    method: 'get',
    path: '/bots/{botId}/invitations',
    operationId: 'listBotInvitations',
    summary:
      'The invitations of the bot that wait, with whether the service sends emails at all; the owner only (task 22.3). The list holds what the owner typed and no word of whether an address has an account',
    response: botInvitationListSchema
  },
  inviteToBot: {
    method: 'post',
    path: '/bots/{botId}/invitations',
    operationId: 'inviteToBot',
    summary:
      'Invites a person by their email, as a viewer or an editor; the owner only. The answer is the same for an address with an account and one without (the invitation, its link, and whether the service sends emails at all); a second invitation to the address takes the place of the first. 409 invitation_own_address, 422 guests_limit when the guests of the bot and the invitations that wait are as many as the plan of the owner allows, 429 invitation_limit (task 22.3, 22.5)',
    body: inviteGuestSchema,
    response: invitedSchema
  },
  handBotOver: {
    method: 'post',
    path: '/bots/{botId}/handover',
    operationId: 'handBotOver',
    summary:
      'Offers the bot to another user by their email, as an invitation whose access is owner, with what the owner stays as (manager, editor, viewer or none); the owner only (task 22.6). The answer is the same for an address with an account and one without; a new offer takes the place of the one that waits; the link is shown to copy where no email goes out. 409 invitation_own_address, 429 invitation_limit',
    body: handBotOverSchema,
    response: invitedSchema
  },
  getBotInvitationLink: {
    method: 'get',
    path: '/bots/{botId}/invitations/{invitationId}/link',
    operationId: 'getBotInvitationLink',
    summary:
      'The link of an invitation that waits, made again for the owner to send it themselves; the link of the email is not ended by it, and the link lets nobody in by itself (task 22.3)',
    response: invitationLinkSchema
  },
  withdrawBotInvitation: {
    method: 'delete',
    path: '/bots/{botId}/invitations/{invitationId}',
    operationId: 'withdrawBotInvitation',
    summary: 'Takes an invitation back: its link stops working and the address is erased (task 22.3)',
    response: deletedSchema
  },
  listBotGifts: {
    method: 'get',
    path: '/bots/{botId}/gifts',
    operationId: 'listBotGifts',
    summary:
      "What guests gave to the bot that stays with it when their access ends (a channel's token, a key, a secret of a data request), each with who gave it; never a value; the owner and a manager (task I-233)",
    response: botGiftListSchema
  },
  readBotReaders: {
    method: 'get',
    path: '/bots/{botId}/readers',
    operationId: 'readBotReaders',
    summary:
      "The readers of the bot, in any state and never with an email, and the working links made for it, for the page of its channels (task 27.4); only the bot's owner, and only while the owner holds readers.manage: 404 for anyone else, a guest of the bot included (the same answer as for a bot that is not there), so that nothing tells them the bot has readers",
    response: botReadersSchema
  },
  listBotGuests: {
    method: 'get',
    path: '/bots/{botId}/guests',
    operationId: 'listBotGuests',
    summary:
      'The guests of the bot, by a name or a masked address, and whether the access of each rests because the owner has more guests than the plan allows; the owner only (task 22.3, 22.5)',
    response: botGuestListSchema
  },
  changeBotGuestAccess: {
    method: 'put',
    path: '/bots/{botId}/guests/{userId}',
    operationId: 'changeBotGuestAccess',
    summary: 'Changes the access of a guest of the bot; the owner only, and the guest is told (task 22.3)',
    body: changeGuestAccessSchema,
    response: deletedSchema
  },
  removeBotGuest: {
    method: 'delete',
    path: '/bots/{botId}/guests/{userId}',
    operationId: 'removeBotGuest',
    summary: 'Ends the access of a guest of the bot; the owner only, and the guest is told (task 22.3)',
    response: deletedSchema
  },
  leaveBot: {
    method: 'post',
    path: '/bots/{botId}/leave',
    operationId: 'leaveBot',
    summary:
      'A guest leaves a bot that was shared with them; the owner is told. 404 for the owner of the bot and for a stranger (task 22.3)',
    response: deletedSchema
  },
  getBotStanding: {
    method: 'get',
    path: '/bots/{botId}/standing',
    operationId: 'getBotStanding',
    summary:
      'What the signed-in user is to the bot (its owner, an editor or a viewer), the owner by name, how many guests it has, and who saved its settings last; any access that sees the bot (task 22.4)',
    response: botStandingSchema
  },
  listSharedBots: {
    method: 'get',
    path: '/shared-bots',
    operationId: 'listSharedBots',
    summary:
      'The bots that other users shared with the signed-in user, each with its owner and the access, and how many guests each of their own bots has (task 22.4)',
    response: botSharingSchema
  },
  listMyInvitations: {
    method: 'get',
    path: '/invitations',
    operationId: 'listMyInvitations',
    summary:
      'The invitations that wait for the signed-in user: those for the confirmed email of their account, which an owner has not refused them (task 22.3)',
    response: myInvitationListSchema
  },
  openInvitation: {
    method: 'post',
    path: '/invitations/open',
    operationId: 'openInvitation',
    summary:
      'What the link of an invitation opens, for the signed-in user. 404 for a link that does not open or has ended; 403 invitation_other_account, with the address that the invitation is for, masked, when the account is another one (task 22.3)',
    body: openInvitationSchema,
    response: myInvitationSchema
  },
  acceptInvitation: {
    method: 'post',
    path: '/invitations/{invitationId}/accept',
    operationId: 'acceptInvitation',
    summary:
      "Accepts an invitation for the confirmed email of the signed-in account, and gives them the access; 404 for anyone else and for an invitation that has ended; 422 guests_limit when the bot has as many guests as the plan of its owner allows now, and the invitation waits (task 22.3, 22.5). For the offer of the bot itself (access owner): 409 handover_busy while a run of the bot, or a resend of its posts, works, 422 handover_does_not_fit with the limits of the new owner's plan that the bot passes in `limits` (task 22.6)",
    response: acceptedInvitationSchema
  },
  declineInvitation: {
    method: 'post',
    path: '/invitations/{invitationId}/decline',
    operationId: 'declineInvitation',
    summary:
      'Declines an invitation, and may refuse every invitation of the same owner from then on; 404 for anyone else and for an invitation that has ended (task 22.3)',
    body: declineInvitationSchema,
    response: deletedSchema
  },
  listRequestSecrets: {
    method: 'get',
    path: '/bots/{botId}/request-secrets',
    operationId: 'listRequestSecrets',
    summary: "Lists the secrets saved for a bot's data requests by name, their masked hints only",
    response: requestSecretListSchema
  },
  setRequestSecret: {
    method: 'put',
    path: '/bots/{botId}/request-secrets/{name}',
    operationId: 'setRequestSecret',
    summary:
      "Keeps the value of a secret of a bot's data requests encrypted under its name, which a request writes as {secret:NAME}, and answers its hint only; 409 request_secret_limit, 503 when secrets cannot be kept (I-196)",
    body: requestSecretSchema,
    response: requestSecretStatusSchema
  },
  deleteRequestSecret: {
    method: 'delete',
    path: '/bots/{botId}/request-secrets/{name}',
    operationId: 'deleteRequestSecret',
    summary:
      "Takes away the value of a secret of a bot's data requests; 409 request_secret_in_use, naming the requests, while one of them uses the name (I-196)",
    response: deletedSchema
  },
  testFixedItem: {
    method: 'post',
    path: '/bots/{botId}/fixed-item-tests',
    operationId: 'testFixedItem',
    summary:
      "Sends a fixed item's data requests now, under the guards of a run, and shows each answer and the values the fields pick; 429 data_request_test_limit",
    body: fixedItemTestSchema,
    response: fixedItemTestResultSchema
  },
  setDestinationToken: {
    method: 'put',
    path: '/bots/{botId}/destinations/{destinationId}/token',
    operationId: 'setDestinationToken',
    summary:
      "Checks a destination's Telegram token and its rights in the channel with Telegram and keeps it encrypted; answers its hint only; 422 secret_refused or channel_*, 503 telegram_unavailable",
    body: destinationTokenSchema,
    response: destinationTokenStatusSchema
  },
  deleteDestinationToken: {
    method: 'delete',
    path: '/bots/{botId}/destinations/{destinationId}/token',
    operationId: 'deleteDestinationToken',
    summary: "Deletes a destination's token",
    response: deletedSchema
  },
  getTelegramChat: {
    method: 'get',
    path: '/account/telegram',
    operationId: 'getTelegramChat',
    summary: "The signed-in user's private chat with the service's Telegram bot, and the newest link to join it",
    response: telegramChatSchema
  },
  createTelegramLink: {
    method: 'post',
    path: '/account/telegram/link',
    operationId: 'createTelegramLink',
    summary:
      'A new link that joins a chat by its Start, in place of the earlier one; it is used once and ends in a few minutes; 503 where the service has no Telegram bot',
    body: newTelegramLinkSchema,
    response: telegramLinkSchema
  },
  leaveTelegramChat: {
    method: 'delete',
    path: '/account/telegram',
    operationId: 'leaveTelegramChat',
    summary: "Leaves the signed-in user's chat with the service's Telegram bot",
    response: deletedSchema
  },
  listTelegramBots: {
    method: 'get',
    path: '/account/telegram-bots',
    operationId: 'listTelegramBots',
    summary:
      "The user's own Telegram bots by their names and token hints, the service's bot that makes new ones, and whether their Telegram account is joined",
    response: userTelegramBotsSchema
  },
  addTelegramBot: {
    method: 'post',
    path: '/account/telegram-bots',
    operationId: 'addTelegramBot',
    summary:
      'Keeps the token of a Telegram bot the user has already, encrypted, once Telegram answers it; 409 telegram_bot_limit, 422 secret_refused, 503 telegram_unavailable',
    body: addTelegramBotSchema,
    response: userTelegramBotSchema
  },
  getChannelConnection: {
    method: 'get',
    path: '/bots/{botId}/channel-connection',
    operationId: 'getChannelConnection',
    summary: 'The connecting of a channel to a bot that goes on or ended last, if any',
    response: channelConnectionAnswerSchema
  },
  startChannelConnection: {
    method: 'post',
    path: '/bots/{botId}/channel-connection',
    operationId: 'startChannelConnection',
    summary:
      "Waits for the user's Telegram bot to be added to their channel, in place of an earlier wait; 409 telegram_not_joined, 503 where secrets cannot be kept",
    body: newChannelConnectionSchema,
    response: channelConnectionAnswerSchema
  },
  confirmChannelConnection: {
    method: 'post',
    path: '/bots/{botId}/channel-connection/confirm',
    operationId: 'confirmChannelConnection',
    summary: 'Connects the channel found although another bot of the user publishes to it',
    response: channelConnectionAnswerSchema
  },
  cancelChannelConnection: {
    method: 'delete',
    path: '/bots/{botId}/channel-connection',
    operationId: 'cancelChannelConnection',
    summary: 'Ends the wait for a channel',
    response: deletedSchema
  },
  listBotTelegramBots: {
    method: 'get',
    path: '/bots/{botId}/telegram-bots',
    operationId: 'listBotTelegramBots',
    summary:
      "The owner's Telegram bots that the bot already uses, with no hint of a token: what a manager may connect a channel with besides their own; the owner and a manager (task I-233)",
    response: botTelegramBotsSchema
  },
  listApiKeys: {
    method: 'get',
    path: '/account/keys',
    operationId: 'listApiKeys',
    summary: "The signed-in user's keys of the search and the model, by their hints",
    response: apiKeyListSchema
  },
  setApiKey: {
    method: 'put',
    path: '/account/keys/{provider}',
    operationId: 'setApiKey',
    summary:
      "Checks the signed-in user's key of a provider with it and keeps it encrypted; answers its hint and state only; 422 secret_refused, 503 provider_unavailable",
    body: apiKeySchema,
    response: apiKeyStatusSchema
  },
  deleteApiKey: {
    method: 'delete',
    path: '/account/keys/{provider}',
    operationId: 'deleteApiKey',
    summary: "Deletes the signed-in user's key of a provider",
    response: deletedSchema
  },
  listBotsWithOwnKeys: {
    method: 'get',
    path: '/account/keys/bots',
    operationId: 'listBotsWithOwnKeys',
    summary: "The signed-in user's bots that have a key of their own, and for which providers (I-188)",
    response: botsWithOwnKeysSchema
  },
  listBotApiKeys: {
    method: 'get',
    path: '/bots/{botId}/keys',
    operationId: 'listBotApiKeys',
    summary:
      "A bot's own keys of the search and the model, by their hints, and the providers whose key the bot's owner has in their account, with no hint of it; the owner and a manager; 404 for any other (I-188, I-233)",
    response: botApiKeyListSchema
  },
  setBotApiKey: {
    method: 'put',
    path: '/bots/{botId}/keys/{provider}',
    operationId: 'setBotApiKey',
    summary:
      "Checks a bot's own key of a provider with it and keeps it encrypted; answers its hint and state only; 422 secret_refused, 503 provider_unavailable (I-188)",
    body: apiKeySchema,
    response: apiKeyStatusSchema
  },
  deleteBotApiKey: {
    method: 'delete',
    path: '/bots/{botId}/keys/{provider}',
    operationId: 'deleteBotApiKey',
    summary: "Deletes a bot's own key of a provider, so that its runs use the account's (I-188)",
    response: deletedSchema
  },
  getOwnAccess: {
    method: 'get',
    path: '/account/access',
    operationId: 'getOwnAccess',
    summary: "The signed-in user's roles and every permission they give, read from the store at each request",
    response: ownAccessSchema
  },
  searchAudit: {
    method: 'post',
    path: '/admin/audit/search',
    operationId: 'searchAudit',
    summary:
      "The audit log of the admins' actions, the newest first, filtered by an action, an admin and an object, a page at a time; audit.view",
    body: auditSearchSchema,
    response: auditListSchema
  },
  listPermissions: {
    method: 'get',
    path: '/admin/permissions',
    operationId: 'listPermissions',
    summary: 'The catalog of permissions; roles.manage',
    response: permissionCatalogSchema
  },
  listRoles: {
    method: 'get',
    path: '/admin/roles',
    operationId: 'listRoles',
    summary: 'The roles with their permissions and holders; roles.manage or admins.manage',
    response: roleListSchema
  },
  createRole: {
    method: 'post',
    path: '/admin/roles',
    operationId: 'createRole',
    summary: 'Makes a role of permissions the admin holds; roles.manage; 403 permission_not_held, 409 role_name_taken',
    body: roleInputSchema,
    response: roleSchema
  },
  updateRole: {
    method: 'put',
    path: '/admin/roles/{roleId}',
    operationId: 'updateRole',
    summary:
      'Renames a role or changes its permissions, each held by the admin; roles.manage; 403 permission_not_held or role_built_in, 409 role_name_taken',
    body: roleInputSchema,
    response: roleSchema
  },
  deleteRole: {
    method: 'delete',
    path: '/admin/roles/{roleId}',
    operationId: 'deleteRole',
    summary: 'Deletes a role, taking it from its holders; roles.manage; 403 permission_not_held or role_built_in',
    response: deletedSchema
  },
  listAdmins: {
    method: 'get',
    path: '/admin/admins',
    operationId: 'listAdmins',
    summary: 'The users who hold a role, with their roles; admins.manage',
    response: adminListSchema
  },
  findAdmin: {
    method: 'post',
    path: '/admin/admins/search',
    operationId: 'findAdmin',
    summary: 'The user of an email, with the roles they hold; admins.manage; 404 when no one has it',
    body: findAdminSchema,
    response: adminSchema
  },
  grantRole: {
    method: 'put',
    path: '/admin/admins/{userId}/roles/{roleId}',
    operationId: 'grantRole',
    summary: 'Gives a user a role whose every permission the admin holds; admins.manage; 403 permission_not_held',
    response: adminSchema
  },
  revokeRole: {
    method: 'delete',
    path: '/admin/admins/{userId}/roles/{roleId}',
    operationId: 'revokeRole',
    summary: 'Takes a role from a user at once; admins.manage; 403 permission_not_held, 409 last_super_admin',
    response: adminSchema
  },
  searchUsers: {
    method: 'post',
    path: '/admin/users/search',
    operationId: 'searchUsers',
    summary:
      'A page of the users, the newest first, those whose email or name has the search in it or whose id it is; users.view',
    body: userSearchSchema,
    response: adminUserListSchema
  },
  getAdminUser: {
    method: 'get',
    path: '/admin/users/{userId}',
    operationId: 'getAdminUser',
    summary: 'A user with their bots, the limits that hold for them and what is raised; users.view; 404',
    response: adminUserDetailSchema
  },
  blockUser: {
    method: 'put',
    path: '/admin/users/{userId}/block',
    operationId: 'blockUser',
    summary:
      'Blocks a user: their sessions end, their requests and sign-in are refused, and their active bots are paused; users.manage; 404, 409 user_is_admin or user_not_active',
    response: adminUserDetailSchema
  },
  unblockUser: {
    method: 'delete',
    path: '/admin/users/{userId}/block',
    operationId: 'unblockUser',
    summary: 'Lets a blocked user in again; their bots stay paused for them to resume; users.manage; 404',
    response: adminUserDetailSchema
  },
  setUserLimits: {
    method: 'put',
    path: '/admin/users/{userId}/limits',
    operationId: 'setUserLimits',
    summary: "Replaces what is raised for a user, each limit a number or none (the plan's again); users.limits; 404",
    body: limitOverrideSchema,
    response: adminUserLimitsSchema
  },
  setUserTestMode: {
    method: 'put',
    path: '/admin/users/{userId}/test-mode',
    operationId: 'setUserTestMode',
    summary: 'Closes the test mode for a user, or opens it again; users.limits; 404',
    body: userTestModeSchema,
    response: adminUserDetailSchema
  },
  setUserServiceKeys: {
    method: 'put',
    path: '/admin/users/{userId}/service-keys',
    operationId: 'setUserServiceKeys',
    summary:
      "Puts a user's bots on the service's keys, or back on the user's own (the keys they saved stay and are not used, and the country no longer stops their test runs); users.limits; the audit log keeps whether the countries' hint was shown; 404",
    body: userServiceKeysSchema,
    response: adminUserDetailSchema
  },
  signOutUserEverywhere: {
    method: 'post',
    path: '/admin/users/{userId}/sign-out',
    operationId: 'signOutUserEverywhere',
    summary: 'Ends every session of a user, here and at the identity provider, and tells them; users.security; 404',
    response: userSignedOutSchema
  },
  resetUserAuthenticator: {
    method: 'post',
    path: '/admin/users/{userId}/reset-authenticator',
    operationId: 'resetUserAuthenticator',
    summary:
      "Turns off a user's multi-factor sign-in at the identity provider, so that a person who lost their phone signs in with the password, and tells them (an account with no authenticator app to turn off changes nothing, tells no one and is not logged); users.security; 404; 409 user_is_admin for a user who holds a role; 429 too_many_attempts; 503 identity_unavailable",
    response: authenticatorResetSchema
  },
  listPendingDeletions: {
    method: 'get',
    path: '/admin/deletions',
    operationId: 'listPendingDeletions',
    summary: 'The deletions of accounts that wait for their time, the earliest erasure first; users.deletion',
    response: pendingDeletionListSchema
  },
  eraseDeletionNow: {
    method: 'post',
    path: '/admin/deletions/{userId}/erase',
    operationId: 'eraseDeletionNow',
    summary:
      "Erases a user's account now, before its time; users.deletion; 404 when the user has no deletion; 409 user_is_admin for a user who holds a role; 429 too_many_attempts; 503 identity_unavailable",
    response: deletionErasedSchema
  },
  cancelPendingDeletion: {
    method: 'delete',
    path: '/admin/deletions/{userId}',
    operationId: 'cancelPendingDeletion',
    summary:
      'Cancels the deletion of a user: the account works again, the bots stay paused, and the user is told; users.deletion; 404 when the user has no deletion or its time has come',
    response: deletionCancelledSchema
  },
  getSignUp: {
    method: 'get',
    path: '/admin/signup',
    operationId: 'getSignUp',
    summary:
      'The switches of the sign-up with the active accounts and the people who wait; signup.manage or waitlist.approve',
    response: signUpSettingsSchema
  },
  setSignUp: {
    method: 'put',
    path: '/admin/signup',
    operationId: 'setSignUp',
    summary: 'Sets the three switches of the sign-up at once: open, waiting list, cap; signup.manage',
    body: signUpSwitchesSchema,
    response: signUpSettingsSchema
  },
  listWaiting: {
    method: 'get',
    path: '/admin/signup/waiting',
    operationId: 'listWaiting',
    summary: 'The waiting list, the longest-waiting first; signup.manage or waitlist.approve',
    response: waitingListSchema
  },
  approveWaiting: {
    method: 'put',
    path: '/admin/signup/waiting/{userId}/approval',
    operationId: 'approveWaiting',
    summary: 'Lets a person of the waiting list in, past the cap too; waitlist.approve; 404 when they are not waiting',
    response: waitingListSchema
  },
  previewAdmission: {
    method: 'post',
    path: '/admin/signup/waiting/preview',
    operationId: 'previewAdmission',
    summary:
      'What letting in the next people of the waiting list by a number would do: how many and who, the longest-waiting first, with their emails confirmed; changes nothing; waitlist.approve',
    body: admitNextSchema,
    response: admissionPreviewSchema
  },
  admitWaiting: {
    method: 'post',
    path: '/admin/signup/waiting/admission',
    operationId: 'admitWaiting',
    summary:
      'Lets in the next people of the waiting list by a number, the longest-waiting first and past the cap, each as the approval of one is, with an entry of the audit log for each; those whose email is not confirmed stay; a person whose approval fails stays on the list and is named; waitlist.approve',
    body: admitNextSchema,
    response: admissionResultSchema
  },
  listWaitlistGroups: {
    method: 'get',
    path: '/admin/signup/groups',
    operationId: 'listWaitlistGroups',
    summary:
      'The groups let in by a number, the newest first, each with its day, its size, and how many of it saw a first post and chose real work; signup.manage or waitlist.approve',
    response: waitlistGroupsSchema
  },
  removeWaiting: {
    method: 'delete',
    path: '/admin/signup/waiting/{userId}',
    operationId: 'removeWaiting',
    summary:
      "Removes a person of the waiting list at their request: their sessions end and the service's record is deleted; signup.manage; 404 when they are not waiting",
    response: waitingListSchema
  },
  listDataRequestHosts: {
    method: 'get',
    path: '/admin/data-requests',
    operationId: 'listDataRequestHosts',
    summary:
      "The outside domains the users' data requests called in the last 30 days, with the calls, the failures and the refusals of each and its last problem, the ones with the most problems first; requests.view",
    response: dataRequestHostsSchema
  },
  listBlockedDomains: {
    method: 'get',
    path: '/admin/data-requests/blocked',
    operationId: 'listBlockedDomains',
    summary: 'The global block list of domains, the newest first; requests.view or requests.block',
    response: blockedDomainsSchema
  },
  blockDomain: {
    method: 'post',
    path: '/admin/data-requests/blocked',
    operationId: 'blockDomain',
    summary:
      'Puts a domain on the block list: no data request reaches it or any name under it; a name or an address that holds one, and a domain already blocked stays as it is; requests.block',
    body: blockDomainSchema,
    response: blockedDomainsSchema
  },
  unblockDomain: {
    method: 'delete',
    path: '/admin/data-requests/blocked/{domain}',
    operationId: 'unblockDomain',
    summary: 'Takes a domain off the block list; requests.block; 404 when it is not on the list',
    response: blockedDomainsSchema
  },
  listOutsideSources: {
    method: 'get',
    path: '/admin/outside-sources',
    operationId: 'listOutsideSources',
    summary:
      "The sources that the service reads from outside, those with a name first and then the hosts asked in the last days: each one's limit, its tries, its queue, its pause, what its requests came to in 24 hours and 7 days, and the servers that fetch it; and the fetching servers with whether they answer; outside.manage",
    response: outsideSourcesSchema
  },
  setOutsideLimit: {
    method: 'put',
    path: '/admin/outside-sources/{source}/limit',
    operationId: 'setOutsideLimit',
    summary:
      'Sets the limit of a source and how many tries a request has, 1 to 5: a pause (drawn between its two ends, never over 60 seconds), the most requests in a minute and in an hour, the most at once, each off when empty; it holds from the next request and reaches the other processes within 5 seconds; a limit with every part off holds nothing back; outside.manage, audited; 400 for a pause whose start is over its end or that is longer than 60 seconds',
    body: outsideLimitSchema,
    response: outsideSourceSchema
  },
  resetOutsideLimit: {
    method: 'delete',
    path: '/admin/outside-sources/{source}/limit',
    operationId: 'resetOutsideLimit',
    summary:
      "Puts back the code's default limit and tries of a source, which an admin's setting replaced; outside.manage, audited; 404 when the source has no setting of an admin",
    response: outsideSourceSchema
  },
  endOutsidePause: {
    method: 'delete',
    path: '/admin/outside-sources/{source}/pause',
    operationId: 'endOutsidePause',
    summary:
      'Ends the pause that a refusal set for a source, for every bot and every server at once: the next request goes by the limit alone, and the site may refuse it again; outside.manage, audited; 404 when the source is not paused',
    response: outsideSourceSchema
  },
  listFetchingServers: {
    method: 'get',
    path: '/admin/fetching-servers',
    operationId: 'listFetchingServers',
    summary:
      'The fetching servers with what each reads, whether it passed its check, its address, how many requests it has not finished and what its requests came to, with the version that a save must name; fetchers.manage',
    response: fetchingServersSchema
  },
  addFetchingServer: {
    method: 'post',
    path: '/admin/fetching-servers',
    operationId: 'addFetchingServer',
    summary:
      'Adds a fetching server by its name, its address and its public address; the answer holds its secret and the command that starts it, shown this once, and the server reads nothing until it is checked and an admin has saved what it reads; fetchers.manage, audited without the secret; 422 for a name or an address that is refused (the message is the reason)',
    body: addFetchingServerSchema,
    response: addedFetchingServerSchema
  },
  checkFetchingServer: {
    method: 'post',
    path: '/admin/fetching-servers/{name}/check',
    operationId: 'checkFetchingServer',
    summary:
      'Asks a server whether it answers, knows the secret and holds the certificate that it proved at its first check, which the check pins when there is none; a runner makes the check, since the API cannot open a secret; fetchers.manage, audited; 404 for a server that is not on the list',
    body: checkFetchingServerSchema,
    response: checkedFetchingServerSchema
  },
  saveFetchingRules: {
    method: 'put',
    path: '/admin/fetching-servers/rules',
    operationId: 'saveFetchingRules',
    summary:
      'Saves what every server reads, the main one included, at once or not at all: refused with 409 when another admin saved since the form was opened (the message names the version) and when a source would be left with no server, and with 422 for a server that has not passed a check or a source that is not on the list; fetchers.manage, audited',
    body: saveFetchingRulesSchema,
    response: fetchingServersSchema
  },
  pauseFetchingServer: {
    method: 'post',
    path: '/admin/fetching-servers/{name}/pause',
    operationId: 'pauseFetchingServer',
    summary:
      'Pauses a server, which takes no new request from the next one and finishes what it has sent, or lets it work again; never refused, but when it leaves a source with no server it needs `confirmed` (409 otherwise); the main server is never paused; fetchers.manage, audited',
    body: pauseFetchingServerSchema,
    response: fetchingServersSchema
  },
  replaceFetchingSecret: {
    method: 'post',
    path: '/admin/fetching-servers/{name}/secret',
    operationId: 'replaceFetchingSecret',
    summary:
      "Gives a server a new secret, shown this once with the command that starts it: it holds from the next request, so the server's own must be changed with it; fetchers.manage, audited without the secret",
    response: addedFetchingServerSchema
  },
  removeFetchingServer: {
    method: 'post',
    path: '/admin/fetching-servers/{name}/remove',
    operationId: 'removeFetchingServer',
    summary:
      'Takes a server away with its rule: refused with 409 when it leaves a source with no server, and when it has requests that it has not finished unless `withoutWaiting`; the main server is never taken away; fetchers.manage, audited',
    body: removeFetchingServerSchema,
    response: fetchingServersSchema
  },
  searchAdminBots: {
    method: 'post',
    path: '/admin/bots/search',
    operationId: 'searchAdminBots',
    summary:
      "A page of every user's bots, the newest first, those whose name or owner's email has the search in it or whose id, or the owner's, it is; bots.view",
    body: adminBotSearchSchema,
    response: adminBotListSchema
  },
  getAdminBot: {
    method: 'get',
    path: '/admin/bots/{botId}',
    operationId: 'getAdminBot',
    summary: 'A bot with its owner and its newest configuration, read-only; bots.view; 404',
    response: adminBotDetailSchema
  },
  searchAdminBotVersions: {
    method: 'post',
    path: '/admin/bots/{botId}/versions/search',
    operationId: 'searchAdminBotVersions',
    summary:
      "A page of the versions of any bot's settings, the newest first, as the user's own page has them (I-204), and for a version that an admin made, who made it (I-205: the audit log names the admin, and the user is never told); a source that its user keeps private is told as private, with no address; bots.view; 404",
    body: botVersionSearchSchema,
    response: adminBotVersionPageSchema
  },
  getAdminBotVersion: {
    method: 'get',
    path: '/admin/bots/{botId}/versions/{version}',
    operationId: 'getAdminBotVersion',
    summary:
      "One version of any bot's settings opened to what each place that it changed was before it and is after it, with the admin who made it; no value of a secret, a token or a key, and no address of a private source; bots.view; 404",
    response: adminBotVersionDetailSchema
  },
  getAdminBotSources: {
    method: 'get',
    path: '/admin/bots/{botId}/sources',
    operationId: 'getAdminBotSources',
    summary: "The sources of a bot's search, each on or off; bots.view or library.manage; 404",
    response: adminBotSourcesSchema
  },
  setAdminBotSource: {
    method: 'put',
    path: '/admin/bots/{botId}/sources/{sourceId}',
    operationId: 'setAdminBotSource',
    summary:
      "Switches one source of a bot's search on or off, as a new version of the bot's settings kept in its owner's name; library.manage; 404",
    body: setBotSourceSchema,
    response: adminBotSourcesSchema
  },
  searchAdminLibrary: {
    method: 'post',
    path: '/admin/library/search',
    operationId: 'searchAdminLibrary',
    summary:
      'A page of the entries of the library (feeds, domains and outlets) by address, each with its state, its tags and, for a feed, whether it answers; those a user keeps private are left out; library.manage or library.review',
    body: adminLibrarySearchSchema,
    response: adminLibraryListSchema
  },
  reviewAdminLibraryEntry: {
    method: 'put',
    path: '/admin/library/{entryId}/review',
    operationId: 'reviewAdminLibraryEntry',
    summary:
      'Approves an entry for the suggestions to every bot, or rejects it (an entry the user kept private is not found); the user who added it is told; library.review; 404',
    body: reviewLibraryEntrySchema,
    response: adminLibraryEntrySchema
  },
  editAdminLibraryEntry: {
    method: 'put',
    path: '/admin/library/{entryId}',
    operationId: 'editAdminLibraryEntry',
    summary:
      "Changes an entry's name, its address (not an outlet's; a feed's is an HTTPS address, and a changed feed is read again by the next check) and its tags; library.manage; 404; 409 for an address another entry has or an outlet's; 422 for an address that cannot name the entry",
    body: editLibraryEntrySchema,
    response: adminLibraryEntrySchema
  },
  searchAdminBotsLibrary: {
    method: 'post',
    path: '/admin/bots-library/search',
    operationId: 'searchAdminBotsLibrary',
    summary:
      'The bots of the bots library for the admins, not the library of sources: the bots that were published, blocked, promoted or marked for the landing page, with their owners (also of the anonymous ones), tags, likes, copies and people who copied, searched, filtered, sorted and in pages of 20, and the figures of the library; bots_library.view or bots_library.manage',
    body: adminBotsLibrarySearchSchema,
    response: adminBotsLibraryListSchema
  },
  getLibraryReviewSettings: {
    method: 'get',
    path: '/admin/bots-library/review-settings',
    operationId: 'getLibraryReviewSettings',
    summary:
      'The settings of the review before a bot is in the bots library: the value for the users without a paid plan, the one for those with a paid plan and the rules by tags in their order, with the tags to choose from; all off by default; bots_library.view or bots_library.manage',
    response: reviewSettingsSchema
  },
  saveLibraryReviewSettings: {
    method: 'put',
    path: '/admin/bots-library/review-settings',
    operationId: 'saveLibraryReviewSettings',
    summary:
      'Saves all the settings of the review at once, the rules in the order given (the first that fits a user holds, above the two values by plan); a change touches no bot that is public and none that waits; bots_library.manage; 409 review_settings_stale when another admin saved since the page read them (basedOn), 409 review_rule_tag_missing for a tag that is not there, 422 for a rule with no tag',
    body: saveReviewSettingsSchema,
    response: reviewSettingsSchema
  },
  getUserLibraryReview: {
    method: 'get',
    path: '/admin/users/{userId}/bots-library-review',
    operationId: 'getUserLibraryReview',
    summary:
      'Which value of the review before the bots library holds for a user now, and by which rule, from their plan and their tags; bots_library.view or bots_library.manage; 404',
    response: reviewDecisionSchema
  },
  previewLibraryBot: {
    method: 'get',
    path: '/admin/bots-library/{botId}/preview',
    operationId: 'previewLibraryBot',
    summary:
      'A bot that its user published as everyone would read it in the bots library, built by the same code as the public view from the snapshot that waits for a review (else the public one), also when the first publishing was rejected, so that an admin reads what they approve; bots_library.view or bots_library.manage; 404',
    response: publicBotSchema
  },
  previewLibraryBotRuns: {
    method: 'get',
    path: '/admin/bots-library/{botId}/preview/runs',
    operationId: 'previewLibraryBotRuns',
    summary:
      'The last runs of a bot that its user published, as everyone would read them on its page, cleaned the same way, for the admin who reviews it; bots_library.view or bots_library.manage; 404',
    response: publicBotRunsSchema
  },
  approveLibraryBot: {
    method: 'post',
    path: '/admin/bots-library/{botId}/approve',
    operationId: 'approveLibraryBot',
    summary:
      'Approves a bot that waits (or was rejected), or an update that waits: it is public at once and its user is told; on an approved bot whose snapshot was updated since with no review it only marks it looked at; the body says what the admin read (snapshotId of the bot and decidedAt of its review), and a decision on another snapshot, or after another decision, is refused; bots_library.manage; 404; 409 review_not_waiting for a bot that was not asked to wait, 409 review_stale for a bot changed since it was read',
    body: approveLibraryBotSchema,
    response: adminLibraryBotSchema
  },
  rejectLibraryBot: {
    method: 'post',
    path: '/admin/bots-library/{botId}/reject',
    operationId: 'rejectLibraryBot',
    summary:
      'Rejects what waits (a first publishing, or an update, which leaves the public snapshot public), with a reason that its user is told and may answer by changing the bot and asking again; the body says what the admin read as approveLibraryBot does; a bot rejected already stays so; bots_library.manage; 404; 409 review_not_waiting for a bot that does not wait, 409 review_stale for a snapshot or a decision other than the one read',
    body: rejectLibraryBotSchema,
    response: adminLibraryBotSchema
  },
  blockLibraryBot: {
    method: 'put',
    path: '/admin/bots-library/{botId}/block',
    operationId: 'blockLibraryBot',
    summary:
      'Blocks a bot that has a public profile, with a reason: it leaves the bots library at once, its runs go on, and its owner is told why; a bot blocked already stays so and nobody is told again; bots_library.manage; 404',
    body: libraryReasonSchema,
    response: adminLibraryBotSchema
  },
  unblockLibraryBot: {
    method: 'delete',
    path: '/admin/bots-library/{botId}/block',
    operationId: 'unblockLibraryBot',
    summary:
      'Ends the block of a bot: it returns to the library if its user published it and nothing else keeps it away, and its owner is told; bots_library.manage; 404',
    response: adminLibraryBotSchema
  },
  promoteLibraryBot: {
    method: 'put',
    path: '/admin/bots-library/{botId}/promotion',
    operationId: 'promoteLibraryBot',
    summary:
      'Promotes a bot to a place among the promoted, which stand first in the library, the lowest place first; a place may be given twice; bots_library.manage; 404',
    body: libraryPlaceSchema,
    response: adminLibraryBotSchema
  },
  unpromoteLibraryBot: {
    method: 'delete',
    path: '/admin/bots-library/{botId}/promotion',
    operationId: 'unpromoteLibraryBot',
    summary: 'Takes a bot out of the promoted; bots_library.manage; 404',
    response: adminLibraryBotSchema
  },
  getLandingLists: {
    method: 'get',
    path: '/admin/bots-library/landing',
    operationId: 'getLandingLists',
    summary:
      'The bots of the landing page for each language of the website: the saved list of each in the order that visitors see, with the version of the list and for each bot whether everyone sees it now, and the two numbers (bots shown, 6 by default, 1 to 12; places in reserve, 0 by default, 0 to 12); bots_library.view or bots_library.manage; never cached',
    response: landingStateSchema
  },
  saveLandingList: {
    method: 'put',
    path: '/admin/bots-library/landing/{language}',
    operationId: 'saveLandingList',
    summary:
      'Saves the list of one language of the website, whole and in the order given (the version of the list that the admin read, and the bot ids): a bot is added, taken out or moved by the list sent, and the answer is every list. A bot that no list held is also put at the end of the list of its own language if that list has room; its author is told once. bots_library.manage; 404 for a language that is not one; 409 landing_list_stale when another admin saved the list since the page read it, 409 landing_list_full when a bot is added to a list that holds as many as the two numbers say, 409 landing_bot_not_public for a bot that is added and is not public now',
    body: saveLandingListSchema,
    response: landingStateSchema
  },
  copyLandingOrder: {
    method: 'post',
    path: '/admin/bots-library/landing/{language}/copy',
    operationId: 'copyLandingOrder',
    summary:
      'Gives the order of the list of one language to every other list: the bots that two lists share come in that order and first, a bot that only the other list holds after them in the order it had; no bot is added or taken out. bots_library.manage; 404; 409 landing_list_stale when the list changed since the page read it',
    body: copyLandingOrderSchema,
    response: landingStateSchema
  },
  saveLandingSettings: {
    method: 'put',
    path: '/admin/bots-library/landing-settings',
    operationId: 'saveLandingSettings',
    summary:
      'Sets the two numbers of the landing page, the same for every language (bots shown, places in reserve); a lowered number takes no bot out of a list. bots_library.manage; 400 for a number out of its range',
    body: landingSettingsSchema,
    response: landingStateSchema
  },
  takePublishRight: {
    method: 'put',
    path: '/admin/users/{userId}/publish-right',
    operationId: 'takePublishRight',
    summary:
      "Takes a user's right to publish bots to the bots library, with a reason: all their public bots are hidden at once and the switch of their cabinet is refused; the user is told why; a right taken already stays so and nobody is told again; bots_library.manage; 404",
    body: libraryReasonSchema,
    response: publishRightSchema
  },
  givePublishRight: {
    method: 'delete',
    path: '/admin/users/{userId}/publish-right',
    operationId: 'givePublishRight',
    summary:
      "Gives a user's right to publish back: their bots that were published return to the library, and the user is told; bots_library.manage; 404",
    response: publishRightSchema
  },
  searchAdminOutlets: {
    method: 'post',
    path: '/admin/outlets/search',
    operationId: 'searchAdminOutlets',
    summary:
      'A page of the outlets of the library by domain, each with its state, its bots and its feed; those a user keeps private are left out; library.manage or outlets.manage',
    body: adminOutletSearchSchema,
    response: adminOutletListSchema
  },
  readBotsTakeSources: {
    method: 'get',
    path: '/outlet-settings',
    operationId: 'readBotsTakeSources',
    summary:
      "Whether the service lets the bots take new sources by themselves (28.8); when it does not, a bot's own checkbox cannot be changed and has no effect; any signed-in user",
    response: outletSettingsSchema
  },
  readOutletSettings: {
    method: 'get',
    path: '/admin/outlet-settings',
    operationId: 'readOutletSettings',
    summary:
      "Whether the bots take new sources by themselves, the service's one switch (on at first); library.manage or outlets.manage",
    response: outletSettingsSchema
  },
  saveOutletSettings: {
    method: 'put',
    path: '/admin/outlet-settings',
    operationId: 'saveOutletSettings',
    summary:
      "Switches the taking of new sources by the bots on or off for the whole service: off, no run adds a site and none searches the feed of a site, whatever a bot's own checkbox says, and what a bot has stays and is read; outlets.manage, audited",
    body: outletSettingsSchema,
    response: outletSettingsSchema
  },
  setAdminOutlet: {
    method: 'put',
    path: '/admin/outlets/{outletId}',
    operationId: 'setAdminOutlet',
    summary:
      'Switches an outlet off (no run uses it and none adds it again) or on (it is pending again, as a source a user added); outlets.manage; 404',
    body: setOutletSchema,
    response: adminOutletSchema
  },
  setAdminOutletFeed: {
    method: 'put',
    path: '/admin/outlets/{outletId}/feed',
    operationId: 'setAdminOutletFeed',
    summary:
      'Gives an outlet the feed at an HTTPS address, which no search replaces; the daily check reads it; library.manage; 404; 422 for an address that is not an HTTPS one',
    body: setOutletFeedSchema,
    response: adminOutletSchema
  },
  removeAdminOutletFeed: {
    method: 'delete',
    path: '/admin/outlets/{outletId}/feed',
    operationId: 'removeAdminOutletFeed',
    summary:
      'Takes the feed from an outlet, and no search gives it another; the feed stays in the library; library.manage; 404',
    response: adminOutletSchema
  },
  searchAdminOutletFeed: {
    method: 'post',
    path: '/admin/outlets/{outletId}/feed/search',
    operationId: 'searchAdminOutletFeed',
    summary:
      'Queues the search of an outlet that has no feed, or none that answers: a runner makes it now, out of its week; library.manage; 404; 409 for an outlet whose feed answers',
    response: feedSearchQueuedSchema
  },
  pauseAdminBot: {
    method: 'put',
    path: '/admin/bots/{botId}/pause',
    operationId: 'pauseAdminBot',
    summary: "Pauses a bot of any user: its schedule stops, as a pause of its owner's does; bots.manage; 404",
    response: adminBotSchema
  },
  resumeAdminBot: {
    method: 'put',
    path: '/admin/bots/{botId}/resume',
    operationId: 'resumeAdminBot',
    summary: 'Resumes a bot of any user, whoever paused it; bots.manage; 404',
    response: adminBotSchema
  },
  runAdminBot: {
    method: 'post',
    path: '/admin/bots/{botId}/runs',
    operationId: 'runAdminBot',
    summary:
      "Starts a run of a bot of any user now, which counts against its owner's runs of the 24 hours; bots.manage; 404, 409 run_in_progress, preview_in_progress, bot_owner_blocked or bot_owner_deleting; a paused bot runs too, and stays paused, 429 run_limit",
    response: runSchema
  },
  listAdminBotRuns: {
    method: 'get',
    path: '/admin/bots/{botId}/runs',
    operationId: 'listAdminBotRuns',
    summary: "A bot's newest runs with their stages, the newest first; runs.view; 404",
    response: runListSchema
  },
  getAdminBotRun: {
    method: 'get',
    path: '/admin/bots/{botId}/runs/{runId}',
    operationId: 'getAdminBotRun',
    summary: 'A run with its breakdown, what it kept and its posts; runs.view; 404',
    response: runDetailSchema
  },
  clearAdminBotRun: {
    method: 'post',
    path: '/admin/bots/{botId}/runs/{runId}/clear',
    operationId: 'clearAdminBotRun',
    summary:
      'Shows what clearing a run takes, and with `confirm` by the same admin within 10 minutes begins to clear it: its messages come down, then the run and all it left go; runs.manage; 404, 409 run_in_progress',
    body: clearRunRequestSchema,
    response: clearRunAnswerSchema
  },
  searchAdminPosts: {
    method: 'post',
    path: '/admin/posts/search',
    operationId: 'searchAdminPosts',
    summary:
      "A page of every user's posts, the newest first, those whose bot's name or owner's email has the search in it or whose bot or run id it is; posts.view",
    body: adminPostSearchSchema,
    response: adminPostListSchema
  },
  adminPostStatistics: {
    method: 'get',
    path: '/admin/posts/statistics',
    operationId: 'adminPostStatistics',
    summary:
      'The news found and taken and the posts published, rejected and deleted, today and over 7 and 30 days, and by channel; posts.view',
    response: adminPostStatisticsSchema
  },
  takeDownAdminPost: {
    method: 'post',
    path: '/admin/bots/{botId}/runs/{runId}/take-down',
    operationId: 'takeDownAdminPost',
    summary:
      "Deletes the posts of a run of any user's bot from their channels; the runner does it; posts.takedown; 404",
    response: queuedSchema
  },
  resendAdminPost: {
    method: 'post',
    path: '/admin/bots/{botId}/runs/{runId}/resend',
    operationId: 'resendAdminPost',
    summary:
      "Sends again what the posts of a run of any user's bot did not deliver; the runner does it; posts.resend; 404",
    response: queuedSchema
  },
  listLimitPresets: {
    method: 'get',
    path: '/admin/limit-presets',
    operationId: 'listLimitPresets',
    summary: 'The presets of limits, by name; users.limits',
    response: limitPresetListSchema
  },
  createLimitPreset: {
    method: 'post',
    path: '/admin/limit-presets',
    operationId: 'createLimitPreset',
    summary:
      'Keeps a preset of limits: a name and the limits it names, each a number or unlimited; users.limits; 409 limit_preset_name_taken',
    body: saveLimitPresetSchema,
    response: limitPresetSchema
  },
  updateLimitPreset: {
    method: 'put',
    path: '/admin/limit-presets/{presetId}',
    operationId: 'updateLimitPreset',
    summary:
      'Changes a preset of limits; no user changes by it, as a preset is copied when it is applied; users.limits; 404; 409 limit_preset_name_taken',
    body: saveLimitPresetSchema,
    response: limitPresetSchema
  },
  deleteLimitPreset: {
    method: 'delete',
    path: '/admin/limit-presets/{presetId}',
    operationId: 'deleteLimitPreset',
    summary: 'Deletes a preset of limits; no user changes by it; users.limits; 404',
    response: limitPresetDeletedSchema
  },
  applyLimitPreset: {
    method: 'post',
    path: '/admin/users/{userId}/limits/apply-preset',
    operationId: 'applyLimitPreset',
    summary:
      "Copies the limits a preset names to the user's raised limits, the others staying as they were, and tells the user; users.limits; 404",
    body: applyLimitPresetSchema,
    response: adminUserLimitsSchema
  },
  listUserTags: {
    method: 'get',
    path: '/admin/user-tags',
    operationId: 'listUserTags',
    summary: 'The tags the admins put on users, by title, each with how many users hold it; users.view',
    response: userTagListSchema
  },
  createUserTag: {
    method: 'post',
    path: '/admin/user-tags',
    operationId: 'createUserTag',
    summary:
      'Makes a tag of users: a title, which no other tag has in any case, and a colour of the fixed list; users.manage; 409 user_tag_title_taken',
    body: saveUserTagSchema,
    response: userTagSchema
  },
  updateUserTag: {
    method: 'put',
    path: '/admin/user-tags/{tagId}',
    operationId: 'updateUserTag',
    summary:
      'Renames or recolours a tag of users, which stays on its users; users.manage; 404; 409 user_tag_title_taken',
    body: saveUserTagSchema,
    response: userTagSchema
  },
  deleteUserTag: {
    method: 'delete',
    path: '/admin/user-tags/{tagId}',
    operationId: 'deleteUserTag',
    summary: 'Deletes a tag of users and takes it from every user who held it, who stay; users.manage; 404',
    response: userTagDeletedSchema
  },
  putUserTag: {
    method: 'put',
    path: '/admin/users/{userId}/tags/{tagId}',
    operationId: 'putUserTag',
    summary: 'Puts a tag on a user, once; the user is not told and does not see it; users.manage; 404',
    response: userTagsOfUserSchema
  },
  takeUserTag: {
    method: 'delete',
    path: '/admin/users/{userId}/tags/{tagId}',
    operationId: 'takeUserTag',
    summary: 'Takes a tag from a user; users.manage; 404',
    response: userTagsOfUserSchema
  },
  searchReaders: {
    method: 'post',
    path: '/admin/readers/search',
    operationId: 'searchReaders',
    summary:
      "The Telegram accounts joined to the service's bot, newest first, filtered by a search, an account, a bot and a state, a page at a time; a person who joined their own chat and pressed Start by no invitation is in it with the state none; the email of an account only for an admin who holds users.view; readers.view or readers.manage",
    body: readerSearchSchema,
    response: adminReaderListSchema
  },
  listReaderBots: {
    method: 'get',
    path: '/admin/readers/bots',
    operationId: 'listReaderBots',
    summary:
      "The bots the admin may give readers to, their own that are not deleted, each with the language of its posts, and the language of the admin's own pages; readers.manage",
    response: readerBotOptionListSchema
  },
  listReaderLinks: {
    method: 'get',
    path: '/admin/readers/links',
    operationId: 'listReaderLinks',
    summary:
      'The invitation links, the newest first, each with how many came by it and never its code, and who made it by name, by email only for an admin who holds users.view; readers.view or readers.manage',
    response: readerLinkListSchema
  },
  makeReaderLink: {
    method: 'post',
    path: '/admin/readers/links',
    operationId: 'makeReaderLink',
    summary:
      "Makes an invitation link for one of the admin's own bots, or for the service, in a language; it never ends and takes any number of people; the answer has the two addresses to copy; readers.manage, audited without the code; 404 for a bot that is not the admin's own; 409 reader_no_service_bot",
    body: makeReaderLinkSchema,
    response: shownReaderLinkSchema
  },
  showReaderLink: {
    method: 'get',
    path: '/admin/readers/links/{linkId}',
    operationId: 'showReaderLink',
    summary:
      'A link that is not cancelled, with the two addresses to copy again; readers.manage; 404 for a link that is cancelled, not there, or whose code does not open',
    response: shownReaderLinkSchema
  },
  cancelReaderLink: {
    method: 'delete',
    path: '/admin/readers/links/{linkId}',
    operationId: 'cancelReaderLink',
    summary: 'Cancels a link: nobody new comes in by it, and those who came stay; readers.manage, audited; 404',
    response: readerLinkCancelledSchema
  },
  readReaderSettings: {
    method: 'get',
    path: '/admin/readers/settings',
    operationId: 'readReaderSettings',
    summary:
      'The clean-up of the records of the stopped and the removed: off until turned on, and its days; readers.view or readers.manage',
    response: readerSettingsSchema
  },
  saveReaderSettings: {
    method: 'put',
    path: '/admin/readers/settings',
    operationId: 'saveReaderSettings',
    summary:
      'Turns the clean-up of the stopped and the removed on or off and sets its days; an old link lets a person whose record was deleted in again; readers.manage, audited',
    body: readerCleanupSchema,
    response: readerSettingsSchema
  },
  addReaderBot: {
    method: 'put',
    path: '/admin/readers/{telegramId}/bots/{botId}',
    operationId: 'addReaderBot',
    summary:
      "Adds an active reader to one of the admin's own bots, once; readers.manage, audited; 404; 409 reader_not_active for a person who stopped, was removed or is no reader (the page offers a link to copy)",
    response: adminReaderSchema
  },
  takeReaderBot: {
    method: 'delete',
    path: '/admin/readers/{telegramId}/bots/{botId}',
    operationId: 'takeReaderBot',
    summary:
      "Takes a reader out of one of the admin's own bots, which stops that bot's posts only; readers.manage, audited; 404 for a bot that is not the admin's own",
    response: adminReaderSchema
  },
  removeReader: {
    method: 'post',
    path: '/admin/readers/{telegramId}/remove',
    operationId: 'removeReader',
    summary:
      'Removes a reader: nothing is sent and an old link does not let them in; their bots are kept for "Add back"; readers.manage, audited; 404',
    response: adminReaderSchema
  },
  addReaderBack: {
    method: 'post',
    path: '/admin/readers/{telegramId}/add-back',
    operationId: 'addReaderBack',
    summary:
      'Brings a removed reader back with the bots they had, active at once; one who also stopped while they were removed comes back as stopped; readers.manage, audited; 404; 409 reader_not_removed',
    response: adminReaderSchema
  },
  changeReaderLanguage: {
    method: 'put',
    path: '/admin/readers/{telegramId}/language',
    operationId: 'changeReaderLanguage',
    summary:
      "Changes the language of what the service's bot says to a reader; readers.manage, audited; 404; 409 reader_has_account for a reader whose chat is joined to an account, which has the account's language",
    body: changeReaderLanguageSchema,
    response: adminReaderSchema
  },
  deleteReader: {
    method: 'delete',
    path: '/admin/readers/{telegramId}',
    operationId: 'deleteReader',
    summary:
      'Deletes the record of a reader at once, as when the person asks; an old link then lets them in again; readers.manage, audited; 404',
    response: readerDeletedSchema
  },
  readDashboard: {
    method: 'get',
    path: '/admin/dashboard',
    operationId: 'readDashboard',
    summary:
      "The health of the services, today's runs and failures, the queues with their dead letters, and the use of the resources; dashboard.view",
    response: adminDashboardSchema
  },
  readUsageSeries: {
    method: 'get',
    path: '/admin/dashboard/usage/{span}',
    operationId: 'readUsageSeries',
    summary:
      "The use of the database's storage, of the queue's memory and of the server's memory and disk over the last hour, day, 7 days or 30 days (span: hour, day, week or month), each with its limit, as sampled every 10 seconds; dashboard.view; 404 for another span",
    response: usageSeriesSchema
  },
  readServiceResources: {
    method: 'get',
    path: '/admin/service',
    operationId: 'readServiceResources',
    summary:
      "The service's keys and Telegram bot with their checks and use, what the test mode brings and its limits, never a key; dashboard.view",
    response: serviceResourcesSchema
  },
  withdrawServiceKey: {
    method: 'post',
    path: '/admin/service/keys/{keyId}/withdraw',
    operationId: 'withdrawServiceKey',
    summary: 'Takes a key of the service out of use until it is put back; defaults.manage; 404',
    response: serviceActionSchema
  },
  restoreServiceKey: {
    method: 'post',
    path: '/admin/service/keys/{keyId}/restore',
    operationId: 'restoreServiceKey',
    summary: 'Puts a key of the service back into use; defaults.manage; 404',
    response: serviceActionSchema
  },
  changeTestLimits: {
    method: 'put',
    path: '/admin/service/test-limits',
    operationId: 'changeTestLimits',
    summary: 'Sets the limits of the test mode, which apply at once; defaults.manage',
    body: testLimitsSchema,
    response: serviceActionSchema
  },
  readLegalAdmin: {
    method: 'get',
    path: '/admin/legal',
    operationId: 'readLegalAdmin',
    summary:
      'Every version of the terms, the privacy policy and the cookie notice, each in force, scheduled or replaced, with how many users accepted it; legal.manage',
    response: legalAdminSchema
  },
  publishLegalVersion: {
    method: 'post',
    path: '/admin/legal/{document}',
    operationId: 'publishLegalVersion',
    summary:
      'Publishes a new version of a legal page, with its texts in Ukrainian and English and in each other language of the website that the admin wrote, the summary of what changed (the same languages) and the time it takes effect (now when none); users are asked to accept it from then; legal.manage; 404 for another page; 409 when the time is not after the newest version; 422 for a time more than 90 days ahead',
    body: publishLegalSchema,
    response: legalPublishedSchema
  },
  cancelLegalVersion: {
    method: 'delete',
    path: '/admin/legal/{document}/{version}',
    operationId: 'cancelLegalVersion',
    summary:
      'Cancels a version that has not taken effect yet; one in force or replaced is kept for good; legal.manage; 404 for a version that is not there; 409 once it took effect',
    response: legalCancelledSchema
  },
  readServiceDefaults: {
    method: 'get',
    path: '/admin/defaults',
    operationId: 'readServiceDefaults',
    summary:
      'The schedule a new bot starts with, the search services it starts with and the limits of the plans, as they hold now; defaults.manage',
    response: serviceDefaultsSchema
  },
  changeDefaultSchedule: {
    method: 'put',
    path: '/admin/defaults/schedule',
    operationId: 'changeDefaultSchedule',
    summary: 'Sets the schedule a new bot starts with; no bot that exists is changed; defaults.manage',
    body: scheduleSchema,
    response: defaultsChangedSchema
  },
  changeNewBotSearch: {
    method: 'put',
    path: '/admin/defaults/new-bot-search',
    operationId: 'changeNewBotSearch',
    summary:
      'Sets which of the search services that need no key, Google News and Bing News, a new bot starts with, on or off; no bot that exists is changed, and a copy of a public bot keeps its own; one stays on, or the change is refused with the reason; defaults.manage',
    body: newBotSearchSchema,
    response: defaultsChangedSchema
  },
  readStarterSets: {
    method: 'get',
    path: '/admin/defaults/starter-sets',
    operationId: 'readStarterSets',
    summary:
      'The starter set of sources of each language, in the order a new bot in that language is given them, and the most a set holds; every set is empty until an admin fills it; defaults.manage',
    response: starterSetsSchema
  },
  searchStarterSources: {
    method: 'post',
    path: '/admin/defaults/starter-sets/search',
    operationId: 'searchStarterSources',
    summary:
      'Searches the sources of the library that may be put in a set, those an admin approved and, for a feed, that answer, with the languages whose sets each stands in; defaults.manage',
    body: starterSearchSchema,
    response: starterCandidatesSchema
  },
  changeStarterSource: {
    method: 'put',
    path: '/admin/defaults/starter-sets/sources/{sourceId}',
    operationId: 'changeStarterSource',
    summary:
      'Sets the languages whose starter sets one source stands in: it joins the end of each set it is new to and leaves the others; one that is not approved, or a feed that does not answer, is refused with the reason, and so is a set that would hold more than the most (409); no bot that exists is changed; defaults.manage; 404',
    body: starterLanguagesSchema,
    response: defaultsChangedSchema
  },
  changeStarterSet: {
    method: 'put',
    path: '/admin/defaults/starter-sets/{language}',
    operationId: 'changeStarterSet',
    summary:
      'Puts the sources of one language in a new order and takes out those left out; it adds none (409 when the set changed meanwhile); no bot that exists is changed; defaults.manage; 404',
    body: starterOrderSchema,
    response: defaultsChangedSchema
  },
  changePlanLimits: {
    method: 'put',
    path: '/admin/defaults/plans/{planId}',
    operationId: 'changePlanLimits',
    summary: 'Sets the limits of a plan, which hold for the next use of them; defaults.manage; 404',
    body: planLimitsSchema,
    response: defaultsChangedSchema
  },
  listAdminPlans: {
    method: 'get',
    path: '/admin/plans',
    operationId: 'listAdminPlans',
    summary:
      'Every plan of the catalog, hidden ones included, in the order the website shows them, with its limits, its visibility and the current price of each period; plans.manage',
    response: adminPlansSchema
  },
  changePlan: {
    method: 'put',
    path: '/admin/plans/{planId}',
    operationId: 'changePlan',
    summary: "Sets a plan's name and whether the website shows it; plans.manage, audited; 404",
    body: changePlanSchema,
    response: planChangedSchema
  },
  changePlanOrder: {
    method: 'put',
    path: '/admin/plans-order',
    operationId: 'changePlanOrder',
    summary:
      'Puts the plans in a new order, each plan of the catalog named once (409 when the list does not name them all); plans.manage, audited',
    body: planOrderSchema,
    response: adminPlansSchema
  },
  changePlanPrices: {
    method: 'put',
    path: '/admin/plans/{planId}/prices',
    operationId: 'changePlanPrices',
    summary:
      'Sets the price of a month and of a year of a paid plan: each period that changed gets a new price, made at the gateway through the port, and applies only to subscriptions that begin from now, while the ones that exist keep theirs (Q29); the free plan has no price (409); 502 when the gateway refuses, and then nothing changes; plans.manage, audited; 404',
    body: setPlanPricesSchema,
    response: planChangedSchema
  },
  changePlanCatalogLimits: {
    method: 'put',
    path: '/admin/plans/{planId}/limits',
    operationId: 'changePlanCatalogLimits',
    summary:
      'Sets the limits of a plan as the page Plans does, the same store as the page Defaults: they hold for the next use of them; plans.manage, audited; 404',
    body: planLimitsSchema,
    response: defaultsChangedSchema
  },
  getBuyingStatus: {
    method: 'get',
    path: '/billing/buying',
    operationId: 'getBuyingStatus',
    summary:
      'Whether the caller may buy a plan now, by the switch of buying (closed, open for a tag, open to everyone), and the regions where the gateway takes no payment, said before the checkout; open to everyone, and a caller who is not signed in may buy only when buying is open to everyone (task 17.3)',
    response: buyingStatusSchema
  },
  startCheckout: {
    method: 'post',
    path: '/billing/checkout',
    operationId: 'startCheckout',
    summary:
      "Makes the gateway's checkout of a paid plan for a period at its current price, and answers the address the buyer is sent to; 403 buying_closed while buying is not open for the user; 409 subscription_exists when the user already has a subscription that holds a plan (its plan is changed instead); 404 for a plan or a period with no current price; 502 when the gateway refuses (task 17.3)",
    body: startCheckoutSchema,
    response: checkoutSchema
  },
  getMySubscription: {
    method: 'get',
    path: '/billing/subscription',
    operationId: 'getMySubscription',
    summary:
      "The signed-in user's subscription that holds a plan, with its state, the end of the paid period and a smaller plan that waits for it; nothing when there is none (task 17.3)",
    response: mySubscriptionSchema
  },
  changeSubscription: {
    method: 'put',
    path: '/billing/subscription',
    operationId: 'changeSubscription',
    summary:
      "Changes the plan or the period of the user's subscription: a bigger one (a dearer price) begins at once and the difference for what is left of the period is paid; a smaller one waits for the end of the paid period, and asking for the current plan takes a waiting change back; 404 with no subscription, 409 while it is ending or a renewal is tried again, 403 buying_closed for a bigger one while buying is not open for the user, 502 when the gateway refuses (task 17.3)",
    body: changeSubscriptionSchema,
    response: mySubscriptionSchema
  },
  cancelSubscription: {
    method: 'delete',
    path: '/billing/subscription',
    operationId: 'cancelSubscription',
    summary:
      "Cancels the user's subscription at the end of the paid period: the plan stays until then, then the account is on the Free plan; asking again changes nothing; 404 with no subscription, 502 when the gateway refuses (task 17.3)",
    response: mySubscriptionSchema
  },
  openCustomerPage: {
    method: 'post',
    path: '/billing/customer-page',
    operationId: 'openCustomerPage',
    summary:
      "Asks the gateway for the address of the customer's own page, where the card is replaced and the invoices are downloaded, and answers it (the link holds for a short time, so it is asked for at each press); 404 with no subscription at a gateway, 502 when the gateway refuses (task 17.7)",
    response: customerPageSchema
  },
  receiveGatewayEvent: {
    method: 'post',
    path: '/billing/webhook',
    operationId: 'receiveGatewayEvent',
    summary:
      "The events of the gateway's live store: the signature is checked on the raw body with the live store's secret alone, the event is stored and answered, then handled once by its id and in any order; reached during the maintenance mode; 401 for a missing or wrong signature or an event of the test mode, 503 when no live store is set (tasks 17.3, 17.15)",
    response: webhookReceivedSchema
  },
  receiveTestGatewayEvent: {
    method: 'post',
    path: '/billing/webhook/test',
    operationId: 'receiveTestGatewayEvent',
    summary:
      "The events of the gateway's test store, handled as the live store's but checked with the test store's secret alone: 401 for an event signed for the live store or of the live mode, 503 when no test store is set (task 17.15)",
    response: webhookReceivedSchema
  },
  getTestPayments: {
    method: 'get',
    path: '/admin/billing/test',
    operationId: 'getTestPayments',
    summary:
      'The page of test payments for the signed-in admin: whether a test store is set, their plan now and the one they are back on when the test ends, what is offered, their test subscription, test trial and its events with nothing personal; billing.test, 404 without it (task 17.15)',
    response: adminTestPaymentsSchema
  },
  startTestCheckout: {
    method: 'post',
    path: '/admin/billing/test/checkout',
    operationId: 'startTestCheckout',
    summary:
      "A checkout of the gateway's test store for the admin's own account, whatever the switch of buying says: a plan and a period, or a daily product of the test store; billing.test, audited (task 17.15)",
    body: startTestCheckoutSchema,
    response: checkoutSchema
  },
  changeTestSubscription: {
    method: 'put',
    path: '/admin/billing/test/subscription',
    operationId: 'changeTestSubscription',
    summary:
      "Changes the plan of the admin's test subscription by the rules of a user's: a bigger one at once, a smaller one at the end of the period; billing.test, audited (task 17.15)",
    body: changeSubscriptionSchema,
    response: adminTestPaymentsSchema
  },
  cancelTestSubscription: {
    method: 'delete',
    path: '/admin/billing/test/subscription',
    operationId: 'cancelTestSubscription',
    summary:
      "Cancels the admin's test subscription at the end of its paid period, as a user's; billing.test, audited (task 17.15)",
    response: adminTestPaymentsSchema
  },
  openTestCustomerPage: {
    method: 'post',
    path: '/admin/billing/test/customer-page',
    operationId: 'openTestCustomerPage',
    summary:
      "The address of the test store's customer page for the admin's test subscription, to see what it offers and try a cancellation there; 404 with no test subscription; billing.test, 404 without it (task 17.15)",
    response: customerPageSchema
  },
  endTest: {
    method: 'post',
    path: '/admin/billing/test/end',
    operationId: 'endTest',
    summary:
      "Ends the admin's test subscription and test trial at once, at the test store and in the service: the account is back on the plan it held without them; billing.test, audited (task 17.15)",
    response: adminTestPaymentsSchema
  },
  sendTestEvent: {
    method: 'post',
    path: '/admin/billing/test/events',
    operationId: 'sendTestEvent',
    summary:
      "Sends for the admin's test subscription what a test card cannot bring (a renewal, a failed one, the end of its tries, a refund, a dispute), made in the gateway's shape and taken by the handling of a webhook; billing.test, audited (task 17.15)",
    body: sendTestEventSchema,
    response: adminTestPaymentsSchema
  },
  startTestTrial: {
    method: 'post',
    path: '/admin/billing/test/trial',
    operationId: 'startTestTrial',
    summary:
      "Begins the admin's test trial of Pro whatever the switch says; it uses up nothing and is told to nobody; billing.test, audited (task 17.15)",
    response: adminTestPaymentsSchema
  },
  getBuying: {
    method: 'get',
    path: '/admin/billing/buying',
    operationId: 'getBuying',
    summary:
      'The switch of buying: closed (the default), open for the people with a chosen tag, or open to everyone, with who changed it last and when; buying.manage (task 17.3)',
    response: adminBuyingSchema
  },
  searchBilling: {
    method: 'post',
    path: '/admin/billing/search',
    operationId: 'searchBilling',
    summary:
      'The subscriptions of the users, the newest first and a page at a time, of one mode (test or live) at a time, by a state, a plan, a period and a user (their id, or a part of their email of at least three letters), each with its price held, its next payment, the smaller plan that waits and why it ended; no card and no secret of the gateway; billing.view (task 17.8)',
    body: billingSearchSchema,
    response: billingListSchema
  },
  searchBillingPayments: {
    method: 'post',
    path: '/admin/billing/payments/search',
    operationId: 'searchBillingPayments',
    summary:
      'The payments the gateway told of, the newest first and a page at a time, of one mode at a time, by a result (paid, failed, refunded, disputed), the days from and to, and a user; each with the amount the gateway says it charged (nothing where the event does not tell it, never the price of a plan), what it was for and its result; billing.view (task 17.8)',
    body: paymentSearchSchema,
    response: paymentListSchema
  },
  getBillingTotals: {
    method: 'get',
    path: '/admin/billing/totals',
    operationId: 'getBillingTotals',
    summary:
      'The three totals of the live mode: the paying users, the income expected of a month (a yearly price by a twelfth, the ending subscriptions left out) and the renewals that failed and are tried again; a test payment, a plan an admin gave and a trial count nowhere; billing.view (task 17.8)',
    response: billingTotalsSchema
  },
  getUserBilling: {
    method: 'get',
    path: '/admin/users/{userId}/billing',
    operationId: 'getUserBilling',
    summary:
      "One user's billing for an admin who helps them: the plan they hold, their subscriptions in both modes, each marked, and the newest events the gateway told of them with what became of each; no card and no secret of the gateway; billing.view; 404 for a user who is not there (task 17.8)",
    response: userBillingSchema
  },
  setBuying: {
    method: 'put',
    path: '/admin/billing/buying',
    operationId: 'setBuying',
    summary:
      'Sets the switch of buying; it holds at once, with no deployment; a tag is named exactly for the position `tagged` (404 when it does not exist); buying.manage, audited (task 17.3)',
    body: setBuyingSchema,
    response: adminBuyingSchema
  },
  checkPromoCode: {
    method: 'post',
    path: '/billing/promo-code',
    operationId: 'checkPromoCode',
    summary:
      "What a promo code does to the price of a plan for a period, told before the checkout: the price with no code, the first payment with it, how many payments the discount lasts, and whether it was cut at the gateway's lowest price; 404 promo_code_invalid for a code that does not work (unknown, off, expired or used up, told alike), 409 promo_code_used for a code this user used; 429 after many wrong codes (task 17.5)",
    body: checkPromoCodeSchema,
    response: checkedPromoCodeSchema
  },
  listPromoCodes: {
    method: 'get',
    path: '/admin/promo-codes',
    operationId: 'listPromoCodes',
    summary:
      'Every promo code, newest first, with its rule, its state (active, disabled, expired, used up), the payments that used it and the checkouts that hold a use; promos.manage (task 17.5)',
    response: adminPromoCodesSchema
  },
  createPromoCode: {
    method: 'post',
    path: '/admin/promo-codes',
    operationId: 'createPromoCode',
    summary:
      'Makes a promo code: a percent off, cents off or free months, for the first payment, a number of payments or every one, with an end date and a number of uses; 409 for a code that exists; promos.manage, audited (task 17.5)',
    body: createPromoCodeSchema,
    response: promoCodeChangedSchema
  },
  changePromoCode: {
    method: 'put',
    path: '/admin/promo-codes/{promoCodeId}',
    operationId: 'changePromoCode',
    summary:
      'Switches a promo code off or on, moves its end date, its number of uses or its note; its discount never changes, and a use already made stays; promos.manage, audited; 404 (task 17.5)',
    body: changePromoCodeSchema,
    response: promoCodeChangedSchema
  },
  getMyTrial: {
    method: 'get',
    path: '/billing/trial',
    operationId: 'getMyTrial',
    summary:
      "The signed-in user's trial: closed while buying is not open for them (it comes with the opening), available, running until a time, used (an account has one), or covered by a plan they hold already; with the days it lasts (task 17.4)",
    response: myTrialSchema
  },
  startTrial: {
    method: 'post',
    path: '/billing/trial',
    operationId: 'startTrial',
    summary:
      "Starts the user's trial of Pro, with no card: 403 buying_closed while buying is not open for the user, by the API too; 409 trial_used when the account had its trial, trial_running when one runs, trial_covered when the user holds Pro or a bigger plan already (task 17.4)",
    response: myTrialSchema
  },
  getPlanChoice: {
    method: 'get',
    path: '/billing/plan-choice',
    operationId: 'getPlanChoice',
    summary:
      "What stays active after the signed-in user's plan shrank (a trial's end, a smaller plan, a subscription or a given plan that ended, a refund): the limits of the plan, each bot with its topics, fixed items and guests and whether it is kept, paused by the plan or paused by the user; `open` is false for an account whose plan did not shrink or that has nothing paused (task 17.9)",
    response: planChoiceSchema
  },
  savePlanChoice: {
    method: 'put',
    path: '/billing/plan-choice',
    operationId: 'savePlanChoice',
    summary:
      "Saves what the user keeps active within the plan's limits: the bots, and for each the topics, fixed items and guests; the rest is paused, never deleted, and comes back when the plan allows it; a bot run that is at work is not broken off. 422 plan_choice_refused when it is more than the plan allows or names what the account does not hold (task 17.9)",
    body: savePlanChoiceSchema,
    response: planChoiceSchema
  },
  getTrialSetting: {
    method: 'get',
    path: '/admin/billing/trial',
    operationId: 'getTrialSetting',
    summary:
      'The length of the trial in days (a week until an admin sets it), with who changed it last and when; buying.manage (task 17.4)',
    response: adminTrialSchema
  },
  setTrialSetting: {
    method: 'put',
    path: '/admin/billing/trial',
    operationId: 'setTrialSetting',
    summary:
      'Sets the length of the trials that begin from now on, from 1 to 90 days; one that runs keeps its end; buying.manage, audited (task 17.4)',
    body: setTrialSchema,
    response: adminTrialSchema
  },
  contactSales: {
    method: 'post',
    path: '/plans/contact',
    operationId: 'contactSales',
    summary:
      'A visitor asks the service to get in touch about the plan "Contact sales": the name, the email and a message, each cut to length; open, limited by address like the open routes of the library (429 with Retry-After) and 429 again while many requests wait for an answer; the answer says nothing of what was sent',
    body: contactSalesSchema,
    response: contactSalesSentSchema
  },
  listSalesRequests: {
    method: 'get',
    path: '/admin/sales-requests',
    operationId: 'listSalesRequests',
    summary: 'The requests of the form "Contact sales" that wait for an answer, the oldest first; plans.manage',
    response: salesRequestsSchema
  },
  deleteSalesRequest: {
    method: 'delete',
    path: '/admin/sales-requests/{requestId}',
    operationId: 'deleteSalesRequest',
    summary:
      "Deletes a request once it is answered, so that no visitor's name, email or message is kept longer than needed; plans.manage, audited; 404",
    response: salesRequestsSchema
  },
  getUserPlanGrants: {
    method: 'get',
    path: '/admin/users/{userId}/plan-grants',
    operationId: 'getUserPlanGrants',
    summary:
      "A user's plan now, the plan given to them that is in force and the plans given before it, the newest first; plans.manage; 404 for a user who is not there (task 17.6)",
    response: userPlanGrantsSchema
  },
  giveUserPlanGrant: {
    method: 'post',
    path: '/admin/users/{userId}/plan-grants',
    operationId: 'giveUserPlanGrant',
    summary:
      'Gives a user a plan of the catalog for nothing, with an end in the future or with none: the free subscription, which is no subscription at the gateway and counts as no payment; it takes the place of the one in force; the limits raised for the user stay as they are; plans.manage, audited; 404 for a user or a plan that is not there, 409 for the Free plan, for an end that is not in the future, and for a user who pays for a plan as big already or who would be given the custom plan while they pay (task 17.6)',
    body: givePlanGrantSchema,
    response: userPlanGrantsSchema
  },
  takeBackUserPlanGrant: {
    method: 'delete',
    path: '/admin/users/{userId}/plan-grants/{grantId}',
    operationId: 'takeBackUserPlanGrant',
    summary:
      "Takes back the plan given to a user that is in force, and the user's plan follows what else they hold (a subscription, else Free); plans.manage, audited; 404 when that gift is not the one in force (task 17.6)",
    response: userPlanGrantsSchema
  },
  compareUserSubscriptions: {
    method: 'post',
    path: '/admin/users/{userId}/subscription-comparison',
    operationId: 'compareUserSubscriptions',
    summary:
      "Compares the user's subscriptions with the gateway's at once, as the daily pass does, and brings them to the gateway's state by the handlers of a webhook; what it could not read is left as it was; buying.manage, audited; 503 when no gateway is set (task 17.12)",
    response: comparisonReportSchema
  },
  retryDeadLetter: {
    method: 'post',
    path: '/admin/queues/retry-job',
    operationId: 'retryDeadLetter',
    summary: 'Puts a failed job back in its queue to be tried once more; queues.manage; 404',
    body: deadLetterActionSchema,
    response: deadLetterHandledSchema
  },
  dropDeadLetter: {
    method: 'post',
    path: '/admin/queues/drop-job',
    operationId: 'dropDeadLetter',
    summary: 'Takes a failed job out of its queue for good; queues.manage; 404',
    body: deadLetterActionSchema,
    response: deadLetterHandledSchema
  },
  listAdminQueues: {
    method: 'get',
    path: '/admin/queues',
    operationId: 'listAdminQueues',
    summary:
      'Every queue of the service with its figures and its newest failed jobs, and the runners that take it; queues.manage',
    response: adminQueuesSchema
  },
  retryAllFailedJobs: {
    method: 'post',
    path: '/admin/queues/retry-all',
    operationId: 'retryAllFailedJobs',
    summary:
      'Puts the failed jobs of one queue back, up to a fixed number at a time, and tells how many; queues.manage; 404',
    body: failedJobsActionSchema,
    response: failedJobsHandledSchema
  },
  dropAllFailedJobs: {
    method: 'post',
    path: '/admin/queues/drop-all',
    operationId: 'dropAllFailedJobs',
    summary:
      'Takes the failed jobs of one queue out for good, up to a fixed number at a time, and tells how many; queues.manage; 404',
    body: failedJobsActionSchema,
    response: failedJobsHandledSchema
  },
  listAdminRunners: {
    method: 'get',
    path: '/admin/runners',
    operationId: 'listAdminRunners',
    summary: 'The runner groups: whether a runner takes each, its bots by state and its queues; runners.manage',
    response: adminRunnersSchema
  },
  listRunnerBots: {
    method: 'post',
    path: '/admin/runners/{group}/bots/search',
    operationId: 'listRunnerBots',
    summary:
      'A page of the bots a runner group takes, the newest first, by a body so that no address holds an email; runners.manage; 404',
    body: runnerBotsRequestSchema,
    response: runnerBotsSchema
  },
  changeRunnerGroup: {
    method: 'put',
    path: '/admin/runners/bots/{botId}',
    operationId: 'changeRunnerGroup',
    summary:
      'Moves a bot of any user to a runner group, which takes its runs from then on; runs in flight keep theirs; runners.manage; 404',
    body: runnerGroupChangeSchema,
    response: runnerGroupChangedSchema
  },
  getBotProfile: {
    method: 'get',
    path: '/bots/{botId}/profile',
    operationId: 'getBotProfile',
    summary:
      'The public profile of a bot of the signed-in user for the bots library: published or not, anonymous or not, the description, what the admins set and whether everyone sees the bot now; 404 for a bot of another user',
    response: botProfileSchema
  },
  updateBotProfile: {
    method: 'put',
    path: '/bots/{botId}/profile',
    operationId: 'updateBotProfile',
    summary:
      'Changes the public profile of a bot of the signed-in user, and publishes it to the bots library or takes it out; 403 publish_refused when an admin blocked the bot or took the right to publish, 422 author_name_missing when the user has no name and the bot is not anonymous; 404',
    body: updateBotProfileSchema,
    response: botProfileSchema
  },
  updateBotInLibrary: {
    method: 'post',
    path: '/bots/{botId}/profile/snapshot',
    operationId: 'updateBotInLibrary',
    summary:
      'Updates the bot in the bots library (I-199): the snapshot that everyone reads is replaced by the bot as it is saved now, or, where an admin reads updates first, a new one waits and the public one stays public until it is approved; only one waits at a time, so 409 update_waiting while an update or a first publishing waits for an admin (I-211); 404; 409 bot_not_published for a bot that is not in the library, 403 publish_refused as updateBotProfile',
    response: botProfileSchema
  },
  takeBackBotUpdate: {
    method: 'delete',
    path: '/bots/{botId}/profile/snapshot',
    operationId: 'takeBackBotUpdate',
    summary:
      "Takes back the update of a public bot that waits for an admin (I-211): only that snapshot is deleted, and the public one, the likes, the history, the places and the changes in the bot stay; the button of the update is free again, the bot leaves the admins' list, and an admin who has the update open is refused with review_stale; 409 no_update_waiting when none waits (a first publishing is taken back by switching the bot out of the library); 404",
    response: botProfileSchema
  },
  getPublicBot: {
    method: 'get',
    path: '/bots-library/bots/{botId}',
    operationId: 'getPublicBot',
    summary:
      'A bot of the bots library as everyone reads it, open to everyone and never cached: only what may be shown of its settings, its author unless it is anonymous; 404 for a bot that is not public, whoever asks; 429 too_many_attempts with Retry-After when one network address asks too often (I-198)',
    response: publicBotSchema
  },
  joinPublicBotChannel: {
    method: 'get',
    path: '/bots-library/bots/{botId}/channels/{channelId}/join',
    operationId: 'joinPublicBotChannel',
    summary:
      'The button that joins a Telegram channel that the owner of a public bot chose to show (I-243): counts the press, never of a crawler or a preview of a link, and sends the browser on (302) to the link stored for that channel and to no other address, never cached; 404 for a bot that is not public or a channel that is not shown; 429 too_many_attempts with Retry-After when one network address asks too often',
    response: { redirect: true }
  },
  getPublicBotRuns: {
    method: 'get',
    path: '/bots-library/bots/{botId}/runs',
    operationId: 'getPublicBotRuns',
    summary:
      'The last few runs of a bot of the bots library that published a post, the newest first, open to everyone and never cached: the day, the counts and the post cleaned of anything private, never a preview, a test or a post that waits, was discarded or taken down; 404 for a bot that is not public, whoever asks; 429 too_many_attempts with Retry-After when one network address asks too often (I-198)',
    response: publicBotRunsSchema
  },
  checkPublicBotCopy: {
    method: 'get',
    path: '/bots-library/bots/{botId}/copy',
    operationId: 'checkPublicBotCopy',
    summary:
      'What the signed-in user is told before they copy a public bot: whether the copy fits the limits of their plan and which limit it would pass, and whether the bot is their own; 404 for a bot that is not public',
    response: copyCheckSchema
  },
  copyPublicBot: {
    method: 'post',
    path: '/bots-library/bots/{botId}/copy',
    operationId: 'copyPublicBot',
    summary:
      "Copies a public bot to the signed-in user: a new bot made of what the public sees of it and nothing else, paused, with no channel and no key, which the plan counts; two presses with the same id make one copy; 403 bot_limit or topic_limit when the plan refuses it, 404 for a bot that is not public, 409 own_bot_copy for the user's own bot",
    body: copyPublicBotSchema,
    response: copiedBotSchema
  },
  searchPublicBots: {
    method: 'post',
    path: '/bots-library/search',
    operationId: 'searchPublicBots',
    summary:
      'A page of the bots library as everyone reads it, open to everyone and never cached: the public bots whose name, description or tags hold the search, by the tags and the language kept, the promoted first and then by likes, by the last run or by the newest; each as a card, with the tags and the languages the filters offer; 429 too_many_attempts with Retry-After when one network address asks too often (I-198)',
    body: librarySearchSchema,
    response: libraryPageSchema
  },
  openReaderInvitation: {
    method: 'post',
    path: '/reader-invitations/open',
    operationId: 'openReaderInvitation',
    summary:
      'What the code of an invitation link opens for a person with no account, for the page of the invitation: the language of the link, the bot name where it is for one bot, and the address in Telegram. 404 alike for a cancelled, an unknown and a malformed code; open to everyone, limited by address, never cached (task 27.5)',
    body: openReaderInvitationSchema,
    response: readerInvitationPageSchema
  },
  getLandingBots: {
    method: 'get',
    path: '/bots-library/landing/{language}',
    operationId: 'getLandingBots',
    summary:
      "The first public bots of the landing page's list of a language of the website, as cards of the library, in the admin's order, as many as the admin set (6 by default); none for an empty list; open to everyone; 404 for a language that is not one; never cached",
    response: libraryLandingSchema
  },
  previewBot: {
    method: 'get',
    path: '/bots/{botId}/profile/preview',
    operationId: 'previewBot',
    summary:
      'A bot of the signed-in user as everyone would read it in the bots library, built by the same code as the public view and shown to its owner alone, also before it is published or while it is hidden; 404 for a bot of another user',
    response: publicBotSchema
  },
  previewBotRuns: {
    method: 'get',
    path: '/bots/{botId}/profile/preview/runs',
    operationId: 'previewBotRuns',
    summary:
      'The last few runs that published a post of a bot of the signed-in user, as everyone would read them on its page in the bots library, cleaned the same way and shown to its owner alone, also before the bot is published; 404 for a bot of another user',
    response: publicBotRunsSchema
  },
  setBotImage: {
    method: 'put',
    path: '/bots/{botId}/profile/images/{slot}',
    operationId: 'setBotImage',
    summary:
      "Keeps a JPEG of at most 64 kB, in base64, as the image or the cover (the slot) of a bot's public profile, and deletes the file it replaces; a cover image takes the place of a cover colour; 422 image_refused, 503 files_unavailable; 404 for a bot of another user or a slot that is none",
    body: avatarSchema,
    response: botProfileSchema
  },
  removeBotImage: {
    method: 'delete',
    path: '/bots/{botId}/profile/images/{slot}',
    operationId: 'removeBotImage',
    summary: "Takes the image or the cover (the slot) away from a bot's public profile and deletes its file; 404",
    response: botProfileSchema
  },
  getBotImageFile: {
    method: 'get',
    path: '/files/bot-images/{name}',
    operationId: 'getBotImageFile',
    summary:
      "The image or the cover of a bot's public profile, with no sign-in while a public snapshot of its bot shows it (I-194; kept for a minute, `Vary: Cookie`), and otherwise only to its signed-in owner and to an admin who sees the bots library's page (`private, no-store`); 404 for a name that is not `<id>.jpg`, a file that is not there, or a picture that the person may not read (as for a file that does not exist), 503 files_unavailable; 429 too_many_attempts with Retry-After when one network address asks too often (I-198)",
    response: { file: AVATAR_CONTENT_TYPE }
  },
  getTagSuggestions: {
    method: 'get',
    path: '/bots-library/tag-suggestions',
    operationId: 'getTagSuggestions',
    summary:
      'The tags that the public bots of other users use, the most used first, for the tags in the settings of a bot; only bots that the one rule of the library shows are counted; 429 too_many_attempts with Retry-After when one network address asks too often (I-198)',
    response: tagSuggestionsSchema
  },
  likeBot: {
    method: 'put',
    path: '/bots-library/bots/{botId}/like',
    operationId: 'likeBot',
    summary:
      "The signed-in user likes a bot of the bots library; once for a user and a bot, so a second press, or two at once, leave one like. Nobody is shown who liked. 404 for a bot that is not public, whoever asks; 409 own_bot_like for the user's own bot, whose like counts for nothing; 429 too_many_attempts when the user asks too often (60 a minute)",
    response: botLikeSchema
  },
  unlikeBot: {
    method: 'delete',
    path: '/bots-library/bots/{botId}/like',
    operationId: 'unlikeBot',
    summary:
      'The signed-in user takes their like of a bot of the bots library back, and it is no error to have none; 404 for a bot that is not public, whoever asks; 429 too_many_attempts when the user asks too often (60 a minute)',
    response: botLikeSchema
  },
  getMyLikes: {
    method: 'post',
    path: '/bots-library/likes/mine',
    operationId: 'getMyLikes',
    summary:
      'Which of up to 24 bots of the bots library the signed-in user liked, and which are their own; a bot that is not public is in neither list; never cached; 429 too_many_attempts when the user asks too often (240 a minute)',
    body: myLikesQuestionSchema,
    response: myLikesSchema
  }
} as const satisfies Record<string, ApiRoute>
