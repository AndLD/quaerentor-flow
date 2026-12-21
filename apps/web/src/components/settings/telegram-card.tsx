'use client'

import { TELEGRAM_LINK_STATE, type TelegramChat } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useCallback, useEffect, useState } from 'react'
import { PendingLabel } from '@/components/account/pending-label'
import { QrCode } from '@/components/security/qr-code'
import { Button } from '@/components/ui/button'
import { createApiClient } from '@/lib/api/client'
import { SettingsCard } from './settings-card'

/** How often the card asks whether Start was pressed. */
const ASK_MS = 3000

/** The link to press Start by: a button on a phone, and a code to scan beside it on a computer. */
function StartLink({ url }: { url: string }): JSX.Element {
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
  const [api] = useState(() => createApiClient())
  const [state, setState] = useState<TelegramChat>()
  const [url, setUrl] = useState<string>()
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  /** The chat as it was when the link was made, to tell a link that ended from one that joined */
  const [before, setBefore] = useState<string>()
  const [ended, setEnded] = useState(false)

  const read = useCallback(async (): Promise<TelegramChat | undefined> => {
    const { data } = await api.GET('/account/telegram').catch(() => ({ data: undefined }))
    if (data) setState(data)
    return data
  }, [api])

  useEffect(() => {
    void api
      .GET('/account/telegram')
      .then(({ data }) => {
        if (data) setState(data)
      })
      .catch(() => undefined)
  }, [api])

  const waiting = url !== undefined && (state?.link === undefined || state.link.state === TELEGRAM_LINK_STATE.Waiting)

  useEffect(() => {
    if (!waiting) return
    const timer = setInterval(() => {
      void read().then((read_) => {
        // The link is gone: Start was pressed, or its time ran out
        if (read_ === undefined || read_.link !== undefined) return
        setUrl(undefined)
        setEnded(read_.chat?.joinedAt === before)
      })
    }, ASK_MS)
    return () => {
      clearInterval(timer)
    }
  }, [waiting, read, before])

  const join = async (move: boolean): Promise<void> => {
    setPending(true)
    setFailed(false)
    setEnded(false)
    const { data } = await api.POST('/account/telegram/link', { body: { move } }).catch(() => ({ data: undefined }))
    if (data) {
      setBefore((await read())?.chat?.joinedAt)
      setUrl(data.url)
    } else setFailed(true)
    setPending(false)
  }

  const leave = async (): Promise<void> => {
    setPending(true)
    setFailed(false)
    const { error } = await api.DELETE('/account/telegram').catch(() => ({ error: true }))
    if (error) setFailed(true)
    setUrl(undefined)
    await read()
    setPending(false)
  }

  if (state?.available !== true) return null
  const taken = state.link?.state === TELEGRAM_LINK_STATE.Taken
  return (
    <SettingsCard title={t('title')} lead={t('lead')}>
      {state.chat !== undefined && <p className="text-sm font-medium">{t('joined', { name: state.chat.name })}</p>}
      {taken && (
        <p role="alert" className="text-sm">
          {t('taken')}
        </p>
      )}
      {waiting && <StartLink url={url} />}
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
