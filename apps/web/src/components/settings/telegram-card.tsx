'use client'

import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { PendingLabel } from '@/components/account/pending-label'
import { QrCode } from '@/components/security/qr-code'
import { Button } from '@/components/ui/button'
import { useTelegramLink } from '@/lib/telegram/use-telegram-link'
import { SettingsCard } from './settings-card'

/** The link to press Start by: a button on a phone, and a code to scan beside it on a computer. */
export function StartLink({ url }: { url: string }): JSX.Element {
  const t = useTranslations('Settings.telegram')
  return (
    <div className="grid gap-3">
      <p className="text-sm">{t('press')}</p>
      <div className="flex flex-wrap items-center gap-4">
        <Button asChild>
          <a href={url} target="_blank" rel="noreferrer">
            {t('open')}
          </a>
        </Button>
        <div className="hidden md:block">
          <QrCode text={url} label={t('qr')} />
        </div>
      </div>
      <p role="status" className="text-sm text-muted-foreground">
        {t('waiting')}
      </p>
    </div>
  )
}

/**
 * The user's private chat with the service's Telegram bot (record 0013): joined by a press of Start from a link, which the card waits for,
 * and left from here. Nothing is shown where the service has no bot.
 */
export function TelegramCard(): JSX.Element | null {
  const t = useTranslations('Settings.telegram')
  const { state, url, waiting, pending, failed, ended, taken, join, leave } = useTelegramLink()

  if (state?.available !== true) return null
  return (
    <SettingsCard id="telegram" title={t('title')} lead={t('lead')}>
      {state.chat !== undefined && <p className="text-sm font-medium">{t('joined', { name: state.chat.name })}</p>}
      {taken && (
        <p role="alert" className="text-sm">
          {t('taken')}
        </p>
      )}
      {waiting && url !== undefined && <StartLink url={url} />}
      {ended && (
        <p role="status" className="text-sm">
          {t('ended')}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        {!waiting && (
          <Button
            type="button"
            variant={state.chat === undefined || taken ? 'default' : 'outline'}
            className="h-auto min-h-9 whitespace-normal"
            disabled={pending}
            onClick={() => void join(taken)}
          >
            <PendingLabel
              pending={pending}
              label={t(taken ? 'move' : state.chat === undefined ? 'join' : 'change')}
              pendingLabel={t('pending')}
            />
          </Button>
        )}
        {state.chat !== undefined && (
          <Button type="button" variant="outline" disabled={pending} onClick={() => void leave()}>
            {t('leave')}
          </Button>
        )}
      </div>
      {failed && (
        <p role="alert" className="text-sm text-destructive">
          {t('failed')}
        </p>
      )}
    </SettingsCard>
  )
}
