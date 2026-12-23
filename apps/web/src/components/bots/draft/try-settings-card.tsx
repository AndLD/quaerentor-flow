'use client'

import { TRY_SETTINGS } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Button } from '@/components/ui/button'
import { useTrySettings } from '@/lib/bots/use-try-settings'

/** What the tests of a bot with a draft take, and the choice of the other (task 21.15): the draft by default. */
export function TrySettingsCard({ botId }: { botId: string }): JSX.Element {
  const t = useTranslations('Bots.draft')
  const { settings, choose } = useTrySettings(botId)
  const live = settings === TRY_SETTINGS.Live
  return (
    <div className="grid gap-2 text-sm" data-testid="try-settings">
      <p className="font-medium">{t('tryTitle')}</p>
      <p className="text-muted-foreground">{t('tryLead')}</p>
      <p role="status">{live ? t('tryingLive') : t('tryingDraft')}</p>
      <Button
        variant="outline"
        className="h-auto min-h-9 w-fit whitespace-normal"
        data-testid="switch-try-settings"
        onClick={() => {
          choose(live ? TRY_SETTINGS.Draft : TRY_SETTINGS.Live)
        }}
      >
        {live ? t('tryDraft') : t('tryLive')}
      </Button>
    </div>
  )
}
