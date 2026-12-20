'use client'

import type { Notification } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'

/** The names of the free tiers as the service's look at itself writes them, and the key of each name's text. */
const RESOURCE_TEXT: Readonly<Record<string, 'databaseStorage' | 'queueMemory'>> = {
  'database storage': 'databaseStorage',
  "queue's memory": 'queueMemory'
}

export interface NotificationWords {
  readonly title: string
  /** What the event names: the bot, the source or the service of a key, the group of runners, the free tier or the number of jobs; empty when it names nothing. */
  readonly detail: string
}

/** The words of a notification: its kind's text, and under it what its parameters name. */
export function useNotificationWords(): (notification: Notification) => NotificationWords {
  const t = useTranslations('Notifications')
  return ({ kind, params }) => {
    const { botName, group, resource, percent, failed, source, service } = params
    const resourceText = typeof resource === 'string' ? RESOURCE_TEXT[resource] : undefined
    const detail = [
      botName,
      source,
      service,
      group,
      resourceText === undefined ? resource : t(`resources.${resourceText}`),
      percent !== undefined && `${String(percent)}%`,
      failed !== undefined && t('failedJobs', { count: Number(failed) })
    ]
      .filter(Boolean)
      .join(' · ')
    return { title: t(`kinds.${kind}`), detail }
  }
}
