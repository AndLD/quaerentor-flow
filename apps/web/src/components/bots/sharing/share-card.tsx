'use client'

import { useTranslations } from 'next-intl'
import { type JSX, useRef, useState } from 'react'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { ShareWindow } from './share-window'

/** On the owner's page of a bot: how many people it is shared with, and the button that opens the window where it is shared (task 22.4). */
export function ShareCard({ botId, name, guests }: { botId: string; name: string; guests: number }): JSX.Element {
  const t = useTranslations('Sharing.card')
  const opener = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  return (
    <SettingsCard id="share" title={t('title')} lead={t('lead')}>
      <p className="text-sm" data-testid="guest-count">
        {t('guests', { count: guests })}
      </p>
      <Button
        ref={opener}
        type="button"
        variant="outline"
        className="w-fit"
        data-testid="share-open"
        onClick={() => {
          setOpen(true)
        }}
      >
        {t('button')}
      </Button>
      {open && (
        <ShareWindow
          botId={botId}
          name={name}
          returnTo={opener}
          onClose={() => {
            setOpen(false)
          }}
        />
      )}
    </SettingsCard>
  )
}
