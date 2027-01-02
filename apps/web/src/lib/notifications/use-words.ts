'use client'

import {
  type BotLanguage,
  DATA_REQUEST_REASON,
  INCIDENT_SEVERITY,
  isPlanEndCause,
  LEGAL_DOCUMENTS,
  type Notification,
  REPORT_STATUS,
  textInLanguage
} from '@quaerentor/contracts'
import { useLocale, useTranslations } from 'next-intl'
import { localeOf } from '@/i18n/locales'
import { PLAN_CHOICE_PATH } from '@/lib/session/areas'
import { useZonedTime } from '@/lib/time/use-zoned-time'

/** The names of the free tiers as the service's look at itself writes them, and the key of each name's text. */
const RESOURCE_TEXT: Readonly<Record<string, 'databaseStorage' | 'queueMemory'>> = {
  'database storage': 'databaseStorage',
  "queue's memory": 'queueMemory'
}

/** The alarms whose end the admins are told in the bell (I-150), by the kind that raised each. */
const ENDED_KINDS = [
  'admin.user_cap_reached',
  'admin.free_tier_near_limit',
  'admin.jobs_piling_up',
  'admin.runner_down',
  'admin.service_check_failed',
  'admin.service_key_near_cap',
  'admin.service_key_spent',
  'admin.incident'
] as const

type EndedKind = (typeof ENDED_KINDS)[number]

const isEndedKind = (value: unknown): value is EndedKind => ENDED_KINDS.some((kind) => kind === value)

/** The kinds that tell what the runner did of a resend, a take-down or a clearing (I-115): the outcome in their parameters says which it was. */
const ANSWER_KINDS = ['post.resent', 'post.taken_down', 'run.cleared'] as const

const isAnswerKind = (value: string): value is (typeof ANSWER_KINDS)[number] =>
  ANSWER_KINDS.some((kind) => kind === value)

/** The kinds that tell a new version of a legal page, or that one is cancelled (I-154): the page, the time and the summary are in their parameters. */
const LEGAL_KINDS = ['account.terms_changed', 'account.terms_change_cancelled'] as const

const isLegalDocument = (value: unknown): value is (typeof LEGAL_DOCUMENTS)[number] =>
  LEGAL_DOCUMENTS.some((document) => document === value)

/** The plans that have their own words on the landing page; any other plan is named by its id. */
const NAMED_PLANS = ['free', 'plus', 'pro', 'custom'] as const

type NamedPlan = (typeof NAMED_PLANS)[number]

const isNamedPlan = (value: string): value is NamedPlan => NAMED_PLANS.some((plan) => plan === value)

/** What the words of a notification of sharing a bot name (task 22.3): the access an invitation gives, its answer, and what became of an access. */
const SHARED_ACCESS = ['viewer', 'editor', 'manager', 'owner'] as const
const SHARED_ANSWERS = ['accepted', 'declined', 'expired'] as const
const SHARED_CHANGES = [
  'viewer',
  'editor',
  'manager',
  'ended',
  'left',
  'resting',
  'restored',
  'owner',
  'new_owner'
] as const

/** What a manager did that the owner is told of (task I-233). */
const MANAGER_ACTS = [
  'published',
  'library_updated',
  'taken_out',
  'author_shown',
  'author_hidden',
  'channel_added',
  'channel_removed',
  'token_given',
  'token_removed',
  'key_given',
  'key_removed',
  'secret_given',
  'secret_removed'
] as const

const oneOf = <Value extends string>(values: readonly Value[], found: unknown): Value | undefined =>
  values.find((value) => value === found)

/** Why a guard stopped a data request, as a key of the words (I-172): the codes have dashes, the keys of the messages underscores. */
const dataRequestReasonKey = (value: unknown): string | undefined => {
  const reason = Object.values(DATA_REQUEST_REASON).find((candidate) => candidate === value)
  return reason?.replaceAll('-', '_')
}

/** What the words of an outcome name, which a notification that did not need one leaves out. */
const NO_OUTCOME_FIGURES = {
  messages: 0,
  items: 0,
  candidates: 0,
  unknown: 0,
  sent: 0,
  missing: 0,
  left: '',
  channels: ''
}

export interface NotificationWords {
  readonly title: string
  /**
   * What the event names: the bot, the channel and how much of a post it got, the source or the service of a key, the group of runners, the
   * free tier or the number of jobs, and why it happened; empty when it names nothing.
   */
  readonly detail: string
  /** Where the person goes on from it: the run whose post a channel got only in part. */
  readonly link?: { readonly href: string; readonly label: string }
}

/** The words of a notification: its kind's text, and under it what its parameters name. */
export function useNotificationWords(timeZone: string): (notification: Notification) => NotificationWords {
  const t = useTranslations('Notifications')
  const plans = useTranslations('Landing.plans')
  const locale = useLocale()
  const { time } = useZonedTime(timeZone)
  return ({ kind, params }) => {
    const {
      of,
      name,
      botName,
      group,
      resource,
      percent,
      failed,
      repaired,
      serviceOnly,
      gatewayOnly,
      count,
      limit,
      provider,
      estimate,
      source,
      service,
      channel,
      sent,
      total,
      reason,
      outcome,
      botId,
      runId,
      until,
      reminder,
      startsAt,
      expectedEnd,
      document,
      effectiveAt,
      more,
      day,
      owner,
      access,
      answer,
      change,
      who,
      act,
      invitationId,
      plan,
      cause,
      periodEnd,
      discount,
      bots,
      topics,
      fixedItems,
      reportId,
      status,
      incidentId,
      severity
    } = params
    const reportStatus = oneOf(Object.values(REPORT_STATUS), status)
    const incidentSeverity = oneOf(Object.values(INCIDENT_SEVERITY), severity)
    const invited = oneOf(SHARED_ACCESS, access)
    const answered = oneOf(SHARED_ANSWERS, answer)
    const changed = oneOf(SHARED_CHANGES, change)
    const managerDid = oneOf(MANAGER_ACTS, act)
    const planName = typeof plan === 'string' ? (isNamedPlan(plan) ? plans(`${plan}.title`) : plan) : undefined
    const resourceText = typeof resource === 'string' ? RESOURCE_TEXT[resource] : undefined
    // The notice of an admin is its text in the person's language; every other event names what it is about
    const legal = LEGAL_KINDS.some((legalKind) => legalKind === kind)
    // A new version of a legal page says what changed in the person's language, as the notice of an admin does
    const notice =
      kind === 'service.notice' || legal
        ? textInLanguage(
            params as Readonly<Partial<Record<BotLanguage, string | number | boolean | undefined>>>,
            localeOf(locale)
          )
        : undefined
    const maintenance = kind.startsWith('service.maintenance_')
    // A blocked data request says why in words, and once the day's cap is hit, how many more domains were held back
    const blocked = kind === 'admin.data_request_blocked'
    const blockedReason = blocked ? dataRequestReasonKey(reason) : undefined
    const detail = [
      legal && isLegalDocument(document) && t(`legalDocuments.${document}`),
      kind === 'account.terms_changed' &&
        typeof effectiveAt === 'string' &&
        t('legalFrom', { time: time(effectiveAt) }),
      notice,
      blocked && more !== undefined && t('dataRequestMore', { count: Number(more), day: String(day ?? '') }),
      name,
      botName,
      kind === 'shared.invitation' && invited !== undefined && t(`sharedAs.${invited}`, { owner: String(owner ?? '') }),
      kind === 'shared.invitation_answered' &&
        answered !== undefined &&
        // The answer to the offer of the bot itself has words of its own (task 22.6)
        t(invited === 'owner' ? `sharedHandover.${answered}` : `sharedAnswer.${answered}`, { who: String(who ?? '') }),
      kind === 'shared.access_changed' &&
        changed !== undefined &&
        t(`sharedChange.${changed}`, { who: String(who ?? '') }),
      kind === 'shared.manager_acted' &&
        managerDid !== undefined &&
        t(`sharedAct.${managerDid}`, { who: String(who ?? '') }),
      kind === 'account.plan_choice' &&
        t('planChoiceLine', { bots: Number(bots), topics: Number(topics), items: Number(fixedItems) }),
      // The status of a report that an admin set, and the severity of an incident
      (kind === 'account.problem_replied' || kind === 'account.report_status') &&
        reportStatus !== undefined &&
        t(`reportStatus.${reportStatus}`),
      kind === 'admin.incident' && incidentSeverity !== undefined && t(`incidentSeverity.${incidentSeverity}`),
      channel,
      sent !== undefined && total !== undefined && t('sentParts', { sent: Number(sent), total: Number(total) }),
      source,
      service,
      group,
      resourceText === undefined ? resource : t(`resources.${resourceText}`),
      percent !== undefined && `${String(percent)}%`,
      failed !== undefined && t('failedJobs', { count: Number(failed) }),
      kind === 'account.payment_failed' && planName !== undefined && t('billing.paymentFailed', { plan: planName }),
      kind === 'account.plan_renewed' &&
        planName !== undefined &&
        typeof periodEnd === 'string' &&
        t('billing.renewedUntil', { plan: planName, time: time(periodEnd) }),
      // The code of the promo discount the renewal was taken under, which the notice's parameters hold when there was one
      kind === 'account.plan_renewed' && typeof discount === 'string' && t('billing.withDiscount', { code: discount }),
      kind === 'account.plan_ended' && isPlanEndCause(cause) && t(`billing.ended.${cause}`),
      kind === 'admin.subscriptions_repaired' &&
        t('subscriptionsRepaired', {
          repaired: Number(repaired ?? 0),
          serviceOnly: Number(serviceOnly ?? 0),
          gatewayOnly: Number(gatewayOnly ?? 0)
        }),
      kind === 'admin.emails_count_high' &&
        t('emailsCountHigh', {
          count: Number(count ?? 0),
          limit: Number(limit ?? 0),
          provider: String(provider ?? ''),
          estimate: Number(estimate ?? 0)
        }),
      kind === 'post.awaits_review' && reminder === 'true' && t('stillWaits'),
      kind === 'post.awaits_review' &&
        reminder !== 'true' &&
        typeof until === 'string' &&
        t('waitsUntil', { until: time(until) }),
      kind === 'post.awaits_review' && reminder !== 'true' && until === undefined && t('waitsNoEnd'),
      maintenance && typeof startsAt === 'string' && t('maintenanceFrom', { time: time(startsAt) }),
      maintenance && typeof expectedEnd === 'string' && t('maintenanceUntil', { time: time(expectedEnd) }),
      isAnswerKind(kind) &&
        typeof outcome === 'string' &&
        t(`outcomes.${kind}.${outcome}`, { ...NO_OUTCOME_FIGURES, ...params }),
      blockedReason === undefined ? reason : t(`dataRequestReasons.${blockedReason}`)
    ]
      .filter(Boolean)
      .join(' · ')
    const toBotPage = kind === 'bot.library_promoted' && typeof botId === 'string'
    const toLanding = kind === 'bot.library_on_landing'
    const toAdminBot = kind === 'admin.placed_bot_changed' && typeof botId === 'string'
    const toInvitation = kind === 'shared.invitation' && typeof invitationId === 'string'
    const toReport =
      (kind === 'account.problem_replied' || kind === 'account.report_status') && typeof reportId === 'string'
    const toIncident = kind === 'admin.incident' && typeof incidentId === 'string'
    const toCard = kind === 'account.payment_failed'
    const toBilling = kind === 'account.plan_ended'
    const toChannels = kind === 'bot.paused_no_chat' && typeof botId === 'string'
    const toChoice = kind === 'account.plan_choice'
    const resendable = kind === 'post.partly_delivered' && typeof botId === 'string' && typeof runId === 'string'
    const toReview = kind === 'post.awaits_review' && typeof botId === 'string' && typeof runId === 'string'
    return {
      // The end of an alarm says which alarm it was
      title: kind === 'admin.alarm_ended' && isEndedKind(of) ? t(`ended.${of}`) : t(`kinds.${kind}`),
      detail,
      ...(resendable && { link: { href: `/app/bots/${botId}/runs/${runId}`, label: t('openToResend') } }),
      ...(toReview && { link: { href: `/app/bots/${botId}/runs/${runId}`, label: t('openToReview') } }),
      ...(toBotPage && { link: { href: `/bots-library/${botId}`, label: t('openBotPage') } }),
      ...(toLanding && { link: { href: '/', label: t('openLanding') } }),
      ...(toAdminBot && {
        link: { href: `/admin/bots-library?search=${encodeURIComponent(botId)}`, label: t('openAdminBot') }
      }),
      ...(toReport && { link: { href: `/app/reports/${reportId}`, label: t('openReport') } }),
      ...(toIncident && { link: { href: `/admin/support/incidents/${incidentId}`, label: t('openIncident') } }),
      ...(toCard && { link: { href: '/app/settings/billing', label: t('billing.changeCard') } }),
      ...(toBilling && { link: { href: '/app/settings/billing', label: t('billing.openBilling') } }),
      ...(toInvitation && { link: { href: `/app/invitations/${invitationId}`, label: t('openInvitation') } }),
      ...(toChannels && { link: { href: `/app/bots/${botId}/channels`, label: t('openChannels') } }),
      ...(toChoice && { link: { href: PLAN_CHOICE_PATH, label: t('openPlanChoice') } })
    }
  }
}
