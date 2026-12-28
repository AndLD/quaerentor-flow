'use client'

import type { SavedBy as Saved } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { useZonedTime } from '@/lib/time/use-zoned-time'

/** Who saved the newest settings of the bot, and when: by a name or a masked address, never an address (task 22.4). */
export function SavedBy({ saved, timeZone }: { saved: Saved | null; timeZone: string }): JSX.Element | null {
  const t = useTranslations('Sharing.savedBy')
  const { time } = useZonedTime(timeZone)
  if (saved === null) return null
  const when = time(saved.at)
  let text: string
  if (saved.by === 'user' && saved.label !== null) {
    text = saved.mine ? t('you', { when }) : t('user', { who: saved.label, when })
  } else if (saved.by === 'admin') text = t('admin', { when })
  else if (saved.by === 'service') text = t('service', { when })
  else text = t('unknown', { when })
  return (
    <p className="text-sm text-muted-foreground" data-selectable data-testid="saved-by">
      {text}
    </p>
  )
}
