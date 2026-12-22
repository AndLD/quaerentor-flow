'use client'

import type { Notification } from '@quaerentor/contracts'
import { useFormatter, useLocale, useTranslations } from 'next-intl'

/** The names of the free tiers as the service's look at itself writes them, and the key of each name's text. */
const RESOURCE_TEXT: Readonly<Record<string, 'databaseStorage' | 'queueMemory'>> = {
  'database storage': 'databaseStorage',
  "queue's memory": 'queueMemory'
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
export function useNotificationWords(): (notification: Notification) => NotificationWords {
  const t = useTranslations('Notifications')
  const locale = useLocale()
  const format = useFormatter()
  return ({ kind, params }) => {
    const {
      botName,
      group,
      resource,
      percent,
      failed,
      source,
      service,
      channel,
      sent,
      total,
      reason,
      botId,
      runId,
      until
    } = params
    const resourceText = typeof resource === 'string' ? RESOURCE_TEXT[resource] : undefined
    // The notice of an admin is its text in the person's language; every other event names what it is about
    const notice = kind === 'service.notice' ? params[locale === 'uk' ? 'uk' : 'en'] : undefined
    const detail = [
      notice,
      botName,
      channel,
      sent !== undefined && total !== undefined && t('sentParts', { sent: Number(sent), total: Number(total) }),
      source,
      service,
      group,
      resourceText === undefined ? resource : t(`resources.${resourceText}`),
      percent !== undefined && `${String(percent)}%`,
      failed !== undefined && t('failedJobs', { count: Number(failed) }),
      kind === 'post.awaits_review' &&
        typeof until === 'string' &&
        t('waitsUntil', { until: format.dateTime(new Date(until), { dateStyle: 'medium', timeStyle: 'short' }) }),
      reason
    ]
      .filter(Boolean)
      .join(' · ')
    const toChannels = kind === 'bot.paused_no_chat' && typeof botId === 'string'
    const resendable = kind === 'post.partly_delivered' && typeof botId === 'string' && typeof runId === 'string'
    const toReview = kind === 'post.awaits_review' && typeof botId === 'string' && typeof runId === 'string'
    return {
      title: t(`kinds.${kind}`),
      detail,
      ...(resendable && { link: { href: `/app/bots/${botId}/runs/${runId}`, label: t('openToResend') } }),
      ...(toReview && { link: { href: `/app/bots/${botId}/runs/${runId}`, label: t('openToReview') } }),
      ...(toChannels && { link: { href: `/app/bots/${botId}/channels`, label: t('openChannels') } })
    }
  }
}
