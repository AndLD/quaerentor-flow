'use client'

import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Button } from '@/components/ui/button'
import type { NewerSettings } from '@/lib/bots/use-bot-save'
import { SavedBy } from './saved-by'
import { SettingsSummary } from './settings-summary'

/**
 * Under a save that was refused because somebody saved meanwhile (task 22.4): who it was and when, that what the reader wrote is still in the form, and the
 * newer settings to look at beside it. The page is read again only when the reader asks, so that nothing they wrote is lost.
 */
export function NewerSettingsNote({ newer, timeZone }: { newer: NewerSettings; timeZone: string }): JSX.Element {
  const t = useTranslations('Sharing.newer')
  return (
    <div
      role="alert"
      className="grid gap-3 rounded-md border border-destructive/40 p-3 text-sm"
      data-testid="newer-note"
    >
      <p className="font-medium">{t('refused')}</p>
      <SavedBy saved={newer.saved} timeZone={timeZone} />
      <p>{t('kept')}</p>
      <details className="grid gap-2">
        <summary
          className="tap-line cursor-pointer font-medium underline-offset-4 hover:underline"
          data-testid="newer-open"
        >
          {t('look')}
        </summary>
        <SettingsSummary configuration={newer.configuration} />
      </details>
      <div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            window.location.reload()
          }}
        >
          {t('reload')}
        </Button>
      </div>
    </div>
  )
}
