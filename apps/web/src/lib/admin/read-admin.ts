import type {
  AdminPlans,
  IncidentCleanup,
  SupportIncident,
  SupportIncidentList,
  SupportReport,
  SupportReportList,
  SalesRequests,
  AdminBuying,
  BillingList,
  BillingTotals,
  AdminTestPayments,
  AdminPromoCodes,
  AdminTrial,
  AlarmSwitches,
  AdminGuest,
  AdminIntroVideos,
  AdminSharedBot,
  AdminBotDetail,
  AdminBotVersionDetail,
  AdminBotVersionPage,
  AdminBotList,
  AdminBotsLibraryList,
  AdminBotSources,
  AdminDashboard,
  AdminLibraryList,
  AdminList,
  AdminReaderList,
  AdminOutletList,
  AdminPostList,
  AdminPostStatistics,
  AdminQueues,
  AdminRunners,
  AdminUserDetail,
  AdminUserList,
  AuditList,
  BlockedDomainList,
  DataRequestHostList,
  ContentStateList,
  EmailCount,
  EmailKinds,
  EmailLogList,
  EmailSending,
  NoticeAudience,
  FetchingServers,
  OutsideSources,
  PendingDeletionList,
  ReaderBotOptionList,
  ReaderLinkList,
  OutletSettings,
  ReaderSettings,
  LandingState,
  ReviewSettings,
  RoleList,
  LegalAdmin,
  RunDetail,
  RunList,
  LimitPreset,
  ServiceDefaults,
  StarterSets,
  ServiceResources,
  SignUpSettings,
  SiteContent,
  UsageSeries,
  UserTagList,
  WaitingList,
  WaitlistGroup
} from '@quaerentor/contracts'
import { runDetailOf } from '@/lib/bots/run-answer'
import { isUnreadableBot, UNREADABLE_BOT } from '@/lib/bots/unreadable'
import { answerOf } from '@/lib/api/answer-of'
import { createServerApi } from '@/lib/api/server-client'

const NOT_FOUND = 404

/** The plans of the catalog with their limits and prices, hidden ones too (task 17.2), asked of the API on the server. */
export async function readAdminPlans(): Promise<AdminPlans> {
  const api = await createServerApi()
  return answerOf(await api.GET('/admin/plans'), 'the plans')
}

/** The requests of the form "Contact sales" that wait for an answer (task 17.10), asked of the API on the server. */
export async function readSalesRequests(): Promise<SalesRequests> {
  const api = await createServerApi()
  return answerOf(await api.GET('/admin/sales-requests'), 'the requests of Contact sales')
}

/** Every kind of message of the alarm chat with its switch (I-245), asked of the API on the server. */
export async function readAlarmSwitches(): Promise<AlarmSwitches> {
  const api = await createServerApi()
  return answerOf(await api.GET('/admin/alarm-switches'), 'the switches of the alarm chat')
}

/** The newest reports of the users for the admins' board of support (task 18.4), asked of the API on the server. */
export async function readSupportReports(): Promise<SupportReportList> {
  const api = await createServerApi()
  return answerOf(await api.POST('/admin/support/reports/search', { body: {} }), 'the reports of the users')
}

/** The newest incidents for the board (task 18.4), asked of the API on the server. */
export async function readSupportIncidents(): Promise<SupportIncidentList> {
  const api = await createServerApi()
  return answerOf(await api.POST('/admin/support/incidents/search', { body: {} }), 'the incidents')
}

/** The clean-up of the closed incidents (task 18.4), asked of the API on the server. */
export async function readIncidentCleanup(): Promise<IncidentCleanup> {
  const api = await createServerApi()
  return answerOf(await api.GET('/admin/support/cleanup'), 'the clean-up of the incidents')
}

/** One report with its conversation (task 18.4), asked of the API on the server; nothing when there is no such report. */
export async function readSupportReport(reportId: string): Promise<SupportReport | null> {
  const api = await createServerApi()
  const answer = await api.GET('/admin/support/reports/{reportId}', { params: { path: { reportId } } })
  if (answer.response.status === NOT_FOUND) return null
  return answerOf(answer, 'the report')
}

/** One incident with the users and bots it hit (task 18.4), asked of the API on the server; nothing when there is no such incident. */
export async function readSupportIncident(incidentId: string): Promise<SupportIncident | null> {
  const api = await createServerApi()
  const answer = await api.GET('/admin/support/incidents/{incidentId}', { params: { path: { incidentId } } })
  if (answer.response.status === NOT_FOUND) return null
  return answerOf(answer, 'the incident')
}

/** The catalog of the public content with each entry's state, asked of the API on the server. */
export async function readContent(): Promise<ContentStateList['entries']> {
  const api = await createServerApi()
  return (await answerOf(await api.GET('/admin/content'), 'the public content')).entries
}

/** The outside domains the users' data requests called, asked of the API on the server. */
export async function readDataRequestHosts(): Promise<DataRequestHostList> {
  const api = await createServerApi()
  return answerOf(await api.GET('/admin/data-requests'), 'the data requests')
}

/** The outside sources with their limits, queues and servers, asked of the API on the server. */
export async function readOutsideSources(): Promise<OutsideSources> {
  const api = await createServerApi()
  return answerOf(await api.GET('/admin/outside-sources'), 'the outside sources')
}

/** The fetching servers with what each reads, asked of the API on the server (task 28.10). */
export async function readFetchingServers(): Promise<FetchingServers> {
  const api = await createServerApi()
  return answerOf(await api.GET('/admin/fetching-servers'), 'the fetching servers')
}

/** The global block list of domains, asked of the API on the server. */
export async function readBlockedDomains(): Promise<BlockedDomainList> {
  const api = await createServerApi()
  return answerOf(await api.GET('/admin/data-requests/blocked'), 'the block list of domains')
}

/** The roles with their permissions and holders, asked of the API on the server. */
export async function readRoles(): Promise<RoleList['roles']> {
  const api = await createServerApi()
  return (await answerOf(await api.GET('/admin/roles'), 'the roles')).roles
}

/** The users who hold a role, with their roles, asked of the API on the server. */
export async function readAdmins(): Promise<AdminList['admins']> {
  const api = await createServerApi()
  return (await answerOf(await api.GET('/admin/admins'), 'the admins')).admins
}

/** The first page of the users, the newest first, asked of the API on the server. */
export async function readUsers(): Promise<AdminUserList> {
  const api = await createServerApi()
  return answerOf(await api.POST('/admin/users/search', { body: {} }), 'the users')
}

/** The tags the admins put on users, each with how many users hold it, asked of the API on the server. */
export async function readUserTags(): Promise<UserTagList['tags']> {
  const api = await createServerApi()
  return (await answerOf(await api.GET('/admin/user-tags'), 'the tags of users')).tags
}

/** A user with their bots and limits, asked of the API on the server; nothing when there is no such user. */
export async function readUser(userId: string): Promise<AdminUserDetail | null> {
  const api = await createServerApi()
  const answer = await api.GET('/admin/users/{userId}', { params: { path: { userId } } })
  if (answer.response.status === NOT_FOUND) return null
  return answerOf(answer, 'the user')
}

/** The deletions of accounts that wait for their time, the earliest erasure first, asked of the API on the server. */
export async function readPendingDeletions(): Promise<PendingDeletionList['deletions']> {
  const api = await createServerApi()
  return (await answerOf(await api.GET('/admin/deletions'), 'the pending deletions')).deletions
}

/** The switches of the sign-up with their counts, the waiting list and the groups let in by a number, asked of the API on the server. */
export async function readSignUp(): Promise<{
  settings: SignUpSettings
  waiting: WaitingList
  groups: WaitlistGroup[]
}> {
  const api = await createServerApi()
  const [settings, waiting, groups] = await Promise.all([
    api.GET('/admin/signup'),
    api.GET('/admin/signup/waiting'),
    api.GET('/admin/signup/groups')
  ])
  return {
    settings: await answerOf(settings, 'the sign-up'),
    waiting: await answerOf(waiting, 'the waiting list'),
    groups: (await answerOf(groups, 'the groups let in')).groups
  }
}

/** The first page of every user's bots, the newest first, asked of the API on the server. */
export async function readBots(): Promise<AdminBotList> {
  const api = await createServerApi()
  return answerOf(await api.POST('/admin/bots/search', { body: {} }), 'the bots')
}

/** The first page of the outlets of the library, by domain, asked of the API on the server. */
export async function readOutlets(): Promise<AdminOutletList> {
  const api = await createServerApi()
  return answerOf(await api.POST('/admin/outlets/search', { body: {} }), 'the outlets')
}

/** The first page of the entries of the library that wait for the review, by address, asked of the API on the server. */
export async function readLibrary(): Promise<AdminLibraryList> {
  const api = await createServerApi()
  return answerOf(await api.POST('/admin/library/search', { body: { state: 'waiting' } }), 'the library')
}

/** The sources of a bot's search, asked of the API on the server; nothing when there is no such bot. */
export async function readBotSources(botId: string): Promise<AdminBotSources | null> {
  const api = await createServerApi()
  const answer = await api.GET('/admin/bots/{botId}/sources', { params: { path: { botId } } })
  if (answer.response.status === NOT_FOUND) return null
  return answerOf(answer, 'the sources of a bot')
}

/** The guests of a bot, asked of the API on the server; nothing when there is no such bot (task 22.5). */
export async function readBotGuests(botId: string): Promise<AdminGuest[] | null> {
  const api = await createServerApi()
  const answer = await api.GET('/admin/bots/{botId}/guests', { params: { path: { botId } } })
  if (answer.response.status === NOT_FOUND) return null
  return (await answerOf(answer, 'the guests of a bot')).guests
}

/** The bots shared with a user, asked of the API on the server; nothing when there is no such user (task 22.5). */
export async function readSharedBots(userId: string): Promise<AdminSharedBot[] | null> {
  const api = await createServerApi()
  const answer = await api.GET('/admin/users/{userId}/shared-bots', { params: { path: { userId } } })
  if (answer.response.status === NOT_FOUND) return null
  return (await answerOf(answer, 'the bots shared with a user')).bots
}

/** A bot of any user with its owner and its configuration, asked of the API on the server; nothing when there is no such bot. */
export async function readBot(botId: string): Promise<AdminBotDetail | typeof UNREADABLE_BOT | null> {
  const api = await createServerApi()
  const answer = await api.GET('/admin/bots/{botId}', { params: { path: { botId } } })
  if (answer.response.status === NOT_FOUND) return null
  if (isUnreadableBot(answer)) return UNREADABLE_BOT
  return answerOf(answer, 'the bot')
}

/** A page of the versions of a bot of any user, the newest first, after the version that the page before it ended at; nothing when there is no such bot (I-205). */
export async function readBotVersions(botId: string, after?: number): Promise<AdminBotVersionPage | null> {
  const api = await createServerApi()
  const answer = await api.POST('/admin/bots/{botId}/versions/search', {
    params: { path: { botId } },
    body: after === undefined ? {} : { after }
  })
  if (answer.response.status === NOT_FOUND) return null
  return answerOf(answer, 'the versions of a bot')
}

/** One version of a bot of any user with what it changed and the admin who made it; nothing when there is no such bot or version. */
export async function readBotVersion(botId: string, version: number): Promise<AdminBotVersionDetail | null> {
  const api = await createServerApi()
  const answer = await api.GET('/admin/bots/{botId}/versions/{version}', {
    params: { path: { botId, version: String(version) } }
  })
  if (answer.response.status === NOT_FOUND) return null
  return answerOf(answer, 'a version of a bot')
}

/** The newest runs of a bot of any user; nothing when there is no such bot. */
export async function readBotRuns(botId: string): Promise<RunList['runs'] | null> {
  const api = await createServerApi()
  const answer = await api.GET('/admin/bots/{botId}/runs', { params: { path: { botId } } })
  if (answer.response.status === NOT_FOUND) return null
  return (await answerOf(answer, 'the runs of a bot')).runs
}

/** A run of a bot of any user with its breakdown and its posts; nothing when there is no such run. */
export async function readBotRun(botId: string, runId: string): Promise<RunDetail | null> {
  const api = await createServerApi()
  const answer = await api.GET('/admin/bots/{botId}/runs/{runId}', { params: { path: { botId, runId } } })
  if (answer.response.status === NOT_FOUND) return null
  return runDetailOf(await answerOf(answer, 'a run'))
}

/** The newest entries of the audit log, asked of the API on the server. */
export async function readAudit(): Promise<AuditList> {
  const api = await createServerApi()
  return answerOf(await api.POST('/admin/audit/search', { body: {} }), 'the audit log')
}

/** How many people a notice to every user reaches, asked of the API on the server. */
export async function readNoticeAudience(): Promise<NoticeAudience> {
  const api = await createServerApi()
  return answerOf(await api.GET('/admin/notices/audience'), 'the people a notice reaches')
}

/** The newest emails the service sent, asked of the API on the server. */
export async function readEmails(): Promise<EmailLogList> {
  const api = await createServerApi()
  return answerOf(await api.POST('/admin/emails/search', { body: {} }), 'the emails')
}

/** The emails of this month and the twelve before, by kind (I-253), asked of the API on the server. */
export async function readEmailCount(): Promise<EmailCount> {
  const api = await createServerApi()
  return answerOf(await api.GET('/admin/emails/count'), 'the count of the emails')
}

/** The kinds of email with the two switches and the settings of the count (I-253), asked of the API on the server. */
export async function readEmailKinds(): Promise<EmailKinds> {
  const api = await createServerApi()
  return answerOf(await api.GET('/admin/emails/kinds'), 'the kinds of email')
}

/** What the box "Also by email" of a sending to every user shows (I-253), asked of the API on the server. */
export async function readEmailSending(): Promise<EmailSending> {
  const api = await createServerApi()
  return answerOf(await api.GET('/admin/emails/sending'), 'the emails of a sending')
}

/** The first page of the posts of every bot, the newest first, asked of the API on the server. */
export async function readPosts(): Promise<AdminPostList> {
  const api = await createServerApi()
  return answerOf(await api.POST('/admin/posts/search', { body: {} }), 'the posts')
}

/** What happened to the posts per period and channel, asked of the API on the server. */
export async function readPostStatistics(): Promise<AdminPostStatistics> {
  const api = await createServerApi()
  return answerOf(await api.GET('/admin/posts/statistics'), 'the statistics of the posts')
}

/** The use of resources over the last hour, asked of the API on the server; the page then takes the newer samples itself. */
export async function readUsageSeries(): Promise<UsageSeries> {
  const api = await createServerApi()
  return answerOf(
    await api.GET('/admin/dashboard/usage/{span}', { params: { path: { span: 'hour' } } }),
    'the use of resources'
  )
}

/** The schedule a new bot starts with and the limits of the plans, asked of the API on the server. */
export async function readServiceDefaults(): Promise<ServiceDefaults> {
  const api = await createServerApi()
  return answerOf(await api.GET('/admin/defaults'), "the service's defaults")
}

/** The starter set of sources of each language, asked of the API on the server (28.9), for the page Defaults. */
export async function readStarterSets(): Promise<StarterSets> {
  const api = await createServerApi()
  return answerOf(await api.GET('/admin/defaults/starter-sets'), 'the starter sets of sources')
}

/** The presets of limits, asked of the API on the server (task 13.19), for the page Defaults (I-241). */
export async function readLimitPresets(): Promise<LimitPreset[]> {
  const api = await createServerApi()
  return (await answerOf(await api.GET('/admin/limit-presets'), 'the presets of limits')).presets
}

/** The words of the website as an admin set them, asked of the API on the server (task 14.10). */
export async function readSiteContent(): Promise<SiteContent> {
  const api = await createServerApi()
  return answerOf(await api.GET('/admin/site-content'), 'the words of the website')
}

/** The intro videos of the landing page as an admin set them, asked of the API on the server (I-166). */
export async function readIntroVideos(): Promise<AdminIntroVideos> {
  const api = await createServerApi()
  return answerOf(await api.GET('/admin/site-content/videos'), 'the intro videos')
}

/** The dashboard of the service, asked of the API on the server. */
export async function readServiceResources(): Promise<ServiceResources> {
  const api = await createServerApi()
  return answerOf(await api.GET('/admin/service'), "the service's resources")
}

export async function readDashboard(): Promise<AdminDashboard> {
  const api = await createServerApi()
  return answerOf(await api.GET('/admin/dashboard'), 'the dashboard')
}

/** The queues with their figures and their failed jobs, asked of the API on the server. */
export async function readQueues(): Promise<AdminQueues> {
  const api = await createServerApi()
  return answerOf(await api.GET('/admin/queues'), 'the queues')
}

/** The runner groups with their bots by state and their queues, asked of the API on the server. */
export async function readRunners(): Promise<AdminRunners> {
  const api = await createServerApi()
  return answerOf(await api.GET('/admin/runners'), 'the runner groups')
}

/** Every version of the legal pages, asked of the API on the server (task 14.11). */
export async function readLegalAdmin(): Promise<LegalAdmin> {
  const api = await createServerApi()
  return answerOf(await api.GET('/admin/legal'), 'the legal pages')
}

/** The first page of the bots library of the admin area (not the library of sources), asked of the API on the server. */
export async function readBotsLibrary(search?: string): Promise<AdminBotsLibraryList> {
  const api = await createServerApi()
  return answerOf(
    await api.POST('/admin/bots-library/search', { body: search === undefined ? {} : { search } }),
    'the bots library'
  )
}

/** The settings of the review before a bot is in the bots library, asked of the API on the server (task 25.10). */
export async function readReviewSettings(): Promise<ReviewSettings> {
  const api = await createServerApi()
  return answerOf(await api.GET('/admin/bots-library/review-settings'), 'the review of the bots library')
}

/** The bots of the landing page for each language, and the two numbers, asked of the API on the server (I-234). */
export async function readLandingLists(): Promise<LandingState> {
  const api = await createServerApi()
  return answerOf(await api.GET('/admin/bots-library/landing'), 'the landing page’s lists of bots')
}

/** The first page of the readers, the newest first, or those of one account, asked of the API on the server. */
export async function readReaders(accountId?: string): Promise<AdminReaderList> {
  const api = await createServerApi()
  return answerOf(
    await api.POST('/admin/readers/search', { body: accountId === undefined ? {} : { accountId } }),
    'the readers'
  )
}

/** The invitation links, never with their codes, asked of the API on the server. */
export async function readReaderLinks(): Promise<ReaderLinkList['links']> {
  const api = await createServerApi()
  return (await answerOf(await api.GET('/admin/readers/links'), 'the invitation links')).links
}

/** The clean-up of the stopped and the removed, asked of the API on the server. */
export async function readReaderSettings(): Promise<ReaderSettings> {
  const api = await createServerApi()
  return answerOf(await api.GET('/admin/readers/settings'), 'the settings of the readers')
}

/** The bots the admin may give readers to, and the language of their own pages, asked of the API on the server. */
export async function readReaderBots(): Promise<ReaderBotOptionList> {
  const api = await createServerApi()
  return answerOf(await api.GET('/admin/readers/bots'), 'the bots to give readers to')
}

/** The service's switch of the bots' taking of new sources (28.8), asked of the API on the server. */
export async function readOutletSettings(): Promise<OutletSettings> {
  const api = await createServerApi()
  return answerOf(await api.GET('/admin/outlet-settings'), "the service's taking of new sources")
}

/** The length of the trial of Pro (task 17.4), asked of the API on the server. */
export async function readTrialSetting(): Promise<AdminTrial> {
  const api = await createServerApi()
  return answerOf(await api.GET('/admin/billing/trial'), 'the length of the trial')
}

/** The page of test payments of the signed-in admin (task 17.15), asked of the API on the server. */
export async function readTestPayments(): Promise<AdminTestPayments> {
  const api = await createServerApi()
  return answerOf(await api.GET('/admin/billing/test'), 'the test payments')
}

/** The switch of buying with the tags to choose from (task 17.3), asked of the API on the server. */
export async function readBuying(): Promise<AdminBuying> {
  const api = await createServerApi()
  return answerOf(await api.GET('/admin/billing/buying'), 'the switch of buying')
}

/** The first page of the live subscriptions for the admins' page of billing (task 17.8), of one user when the page is opened from theirs, asked on the server. */
export async function readBilling(user: string | null = null): Promise<BillingList> {
  const api = await createServerApi()
  return answerOf(
    await api.POST('/admin/billing/search', { body: { mode: 'live', ...(user !== null && { user }) } }),
    'the subscriptions'
  )
}

/** The totals of the live mode at the top of the page of billing (task 17.8), asked of the API on the server. */
export async function readBillingTotals(): Promise<BillingTotals> {
  const api = await createServerApi()
  return answerOf(await api.GET('/admin/billing/totals'), 'the totals of billing')
}

/** The promo codes with their states and uses (task 17.5), asked of the API on the server. */
export async function readPromoCodes(): Promise<AdminPromoCodes> {
  const api = await createServerApi()
  return answerOf(await api.GET('/admin/promo-codes'), 'the promo codes')
}
