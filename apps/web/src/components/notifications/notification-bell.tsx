'use client'

import { BellIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useNotifications } from '@/lib/notifications/use-notifications'
import { NotificationList } from './notification-list'
import { NotificationToasts } from './notification-toasts'

/** The most that the badge counts: a larger number shows as this with a plus. */
const MAX_BADGE = 99

/** The header's bell: how many are unread, under it the list, and a toast for each new one. */
export function NotificationBell({ timeZone }: { timeZone: string }): JSX.Element {
  const t = useTranslations('Notifications')
  const centre = useNotifications()
  const { unread, toasts, dismiss } = centre

  return (
    <>
      <Popover>
        <PopoverTrigger asChild>
          <Button variant="outline" size="icon" className="relative shrink-0" aria-label={t('bell', { count: unread })}>
            <BellIcon />
            {unread > 0 && (
              <span
                aria-hidden="true"
                className="absolute -top-1.5 -right-1 min-w-5 rounded-full bg-primary px-1 text-xs leading-5 font-medium text-primary-foreground"
              >
                {unread > MAX_BADGE ? `${String(MAX_BADGE)}+` : unread}
              </span>
            )}
          </Button>
        </PopoverTrigger>
        <PopoverContent aria-label={t('title')}>
          <NotificationList centre={centre} timeZone={timeZone} />
        </PopoverContent>
      </Popover>
      <NotificationToasts toasts={toasts} onDismiss={dismiss} timeZone={timeZone} />
    </>
  )
}
