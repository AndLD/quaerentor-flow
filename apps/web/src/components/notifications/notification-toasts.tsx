'use client'

import type { Notification } from '@quaerentor/contracts'
import { XIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { type JSX, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { Link } from '@/i18n/navigation'
import { useNotificationWords } from '@/lib/notifications/use-words'

/** How long a toast stays. */
export const TOAST_MS = 8000

function Toast({
  notification,
  timeZone,
  onDismiss
}: {
  notification: Notification
  timeZone: string
  onDismiss: (id: string) => void
}): JSX.Element {
  const t = useTranslations('Notifications')
  const { title, detail, link } = useNotificationWords(timeZone)(notification)
  const { id } = notification

  useEffect(() => {
    const timer = setTimeout(() => {
      onDismiss(id)
    }, TOAST_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [id, onDismiss])

  return (
    <div className="pointer-events-auto max-sm:not-last:hidden flex w-full items-start gap-2 rounded-md border bg-background p-3 shadow-md sm:w-80">
      <div className="min-w-0 flex-1 break-words">
        <p className="text-sm font-medium">{title}</p>
        {detail !== '' && <p className="text-sm text-muted-foreground">{detail}</p>}
        {link !== undefined && (
          <Link href={link.href} className="block text-sm underline underline-offset-4">
            {link.label}
          </Link>
        )}
      </div>
      <Button
        variant="ghost"
        size="icon"
        className="size-6 shrink-0"
        aria-label={t('dismiss')}
        onClick={() => {
          onDismiss(id)
        }}
      >
        <XIcon className="size-4" />
      </Button>
    </div>
  )
}

/**
 * The new notifications at the bottom of the screen; the region is always there, so that a screen reader says what arrives in it. A log and
 * not a status: a page has its own status for what its forms did. A phone shows the newest alone, so that the page under them stays in reach.
 */
export function NotificationToasts({
  toasts,
  timeZone,
  onDismiss
}: {
  toasts: readonly Notification[]
  timeZone: string
  onDismiss: (id: string) => void
}): JSX.Element {
  const t = useTranslations('Notifications')

  return (
    <div
      role="log"
      aria-label={t('arrived')}
      className="pointer-events-none fixed inset-x-3 bottom-3 z-40 flex flex-col items-end gap-2"
    >
      {toasts.map((notification) => (
        <Toast key={notification.id} notification={notification} timeZone={timeZone} onDismiss={onDismiss} />
      ))}
    </div>
  )
}
