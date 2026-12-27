import { BOT_STANDING, type BotStanding } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'

/** At the top of each page of a bot that is another user's, whose it is and what the reader may do with it (task 22.4); nothing for the owner. */
export function StandingNote({ standing }: { standing: BotStanding }): JSX.Element | null {
  const t = useTranslations('Sharing.standing')
  if (standing.access === BOT_STANDING.Owner) return null
  return (
    <div role="note" className="grid gap-1 rounded-md border bg-muted/40 p-3 text-sm" data-testid="standing-note">
      <p className="font-medium" data-selectable>
        {t('of', { owner: standing.ownerName })}
      </p>
      <p>{t(standing.access === BOT_STANDING.Editor ? 'editor' : 'viewer', { owner: standing.ownerName })}</p>
    </div>
  )
}
