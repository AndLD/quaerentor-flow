'use client'

import { useFormatter, useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Button } from '@/components/ui/button'
import { Link } from '@/i18n/navigation'
import type { NotificationCentre } from '@/lib/notifications/use-notifications'
import { useNotificationWords } from '@/lib/notifications/use-words'
import { NOTIFICATION_SETTINGS_PATH } from '@/lib/session/areas'
import { cn } from '@/lib/utils'

/** The list of the notifications, the newest first, with the marking of all of them read and the way to the older ones. */
export function NotificationList({ centre }: { centre: NotificationCentre }): JSX.Element {
  const t = useTranslations('Notifications')
  const format = useFormatter()
  const words = useNotificationWords()
  const { items, unread, failed, reload, loadOlder, readAll } = centre
  // The list opens on the reader's own clock
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-medium">{t('title')}</h2>
        {unread > 0 && (
          <Button variant="ghost" size="sm" onClick={readAll}>
            {t('readAll')}
          </Button>
        )}
      </div>
      {failed && (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
          <p>{t('failed')}</p>
          <Button variant="outline" size="sm" onClick={reload}>
            {t('again')}
          </Button>
        </div>
      )}
      {items?.length === 0 && <p className="text-sm text-muted-foreground">{t('none')}</p>}
      {items === null && !failed && <p className="text-sm text-muted-foreground">{t('loading')}</p>}
      {items !== null && items.length > 0 && (
        <div className="max-h-[60dvh] overflow-y-auto">
          <ul className="divide-y">
            {items.map((notification) => {
              const { title, detail, link } = words(notification)
              const isUnread = notification.readAt === null
              return (
                <li key={notification.id} className="flex gap-2 py-2">
                  <span
                    aria-hidden="true"
                    className={cn('mt-1.5 size-2 shrink-0 rounded-full', isUnread && 'bg-primary')}
                  />
                  <div data-selectable className="min-w-0 break-words">
                    <p className={cn('text-sm', isUnread && 'font-medium')}>
                      {isUnread && <span className="sr-only">{`${t('unread')}: `}</span>}
                      {title}
                    </p>
                    {detail !== '' && <p className="text-sm text-muted-foreground">{detail}</p>}
                    {link !== undefined && (
                      <Link href={link.href} className="block text-sm underline underline-offset-4">
                        {link.label}
                      </Link>
                    )}
                    <time dateTime={notification.at} className="text-xs text-muted-foreground">
                      {format.dateTime(new Date(notification.at), {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                        timeZone
                      })}
                    </time>
                  </div>
                </li>
              )
            })}
          </ul>
          {loadOlder !== null && (
            <Button variant="outline" size="sm" className="my-2 w-full" onClick={loadOlder}>
              {t('older')}
            </Button>
          )}
        </div>
      )}
      <Link href={NOTIFICATION_SETTINGS_PATH} className="w-fit text-sm underline underline-offset-4">
        {t('settingsLink')}
      </Link>
    </div>
  )
}
