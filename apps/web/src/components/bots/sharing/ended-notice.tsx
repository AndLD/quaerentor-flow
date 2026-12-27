import { useTranslations } from 'next-intl'
import type { JSX } from 'react'

/** On the list of the bots, why the visitor was brought there: an access that ended while a page of the bot was open, or a bot they left (task 22.4). */
export function EndedNotice({ reason }: { reason: 'ended' | 'left' }): JSX.Element {
  const t = useTranslations('Sharing.ended')
  return (
    <p role="status" className="rounded-md border bg-muted/40 p-3 text-sm" data-testid="ended-notice">
      {t(reason)}
    </p>
  )
}
