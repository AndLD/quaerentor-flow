'use client'

import { type Bot, type ChannelConnection, CONNECTION_STATE, type UserTelegramBot } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { QrCode } from '@/components/security/qr-code'
import { Button } from '@/components/ui/button'
import { createApiClient } from '@/lib/api/client'
import { type Failure, failureOf, NETWORK_FAILURE } from '@/lib/forms/failure'
import { addToChannelUrl, botChatUrl } from '@/lib/telegram/links'
import { type ConnectionOfPage, useChannelConnection } from '@/lib/telegram/use-channel-connection'

/** Whether the user has a channel already, which decides which way is shown first. */
type Way = 'have' | 'new'

/** The channel of the user's Telegram bot: asked about, waited for, and shown once connected. */
export function LinkChannelStep({
  bot,
  telegramBots,
  selected,
  onConnected,
  onChanged
}: {
  bot: Bot
  telegramBots: readonly UserTelegramBot[]
  selected: string
  onConnected: () => void
  onChanged: (bot: Bot) => void
}): JSX.Element {
  const t = useTranslations('Bots.channels.connect.channel')
  const connecting = useChannelConnection(bot.id, onConnected)
  const [way, setWay] = useState<Way>('have')
  const { connection, pending, failure, start, confirm, cancel } = connecting
  const username = connection?.bot.username ?? telegramBots.find((one) => one.id === selected)?.username ?? ''

  const choose = (chosen: Way): void => {
    setWay(chosen)
    void start(selected)
  }
  const question = (
    <div className="grid gap-3">
      <p className="text-sm">{t('question')}</p>
      <div className="flex flex-wrap gap-3">
        <Button
          type="button"
          className="h-auto min-h-9 whitespace-normal"
          disabled={pending}
          onClick={() => {
            choose('have')
          }}
        >
          {t('yes')}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="h-auto min-h-9 whitespace-normal"
          disabled={pending}
          onClick={() => {
            choose('new')
          }}
        >
          {t('no')}
        </Button>
      </div>
    </div>
  )

  return (
    <div className="grid gap-3">
      <h3 className="font-medium">{t('title')}</h3>
      {connection === undefined && question}
      {connection !== undefined &&
        (connection.state === CONNECTION_STATE.Waiting || connection.state === CONNECTION_STATE.Confirmed) && (
          <Waiting connection={connection} way={way} username={username} onCancel={() => void cancel()} />
        )}
      {connection?.state === CONNECTION_STATE.Shared && (
        <Shared
          connection={connection}
          pending={pending}
          onConfirm={() => void confirm()}
          onCancel={() => void cancel()}
        />
      )}
      {connection?.state === CONNECTION_STATE.Connected && (
        <Connected connection={connection} bot={bot} onChanged={onChanged} connecting={connecting} />
      )}
      {connection?.state === CONNECTION_STATE.Ended && (
        <div className="grid gap-3">
          <p role="alert" className="text-sm">
            {connection.problem === undefined ? t('ended') : t(`problem.${connection.problem}`)}
          </p>
          <Button type="button" variant="outline" className="w-fit" onClick={() => void cancel()}>
            {t('again')}
          </Button>
        </div>
      )}
      <FormFailure failure={failure} />
    </div>
  )
}

/** The links that add the bot to a channel, the way the user chose first, while the page waits for Telegram. */
function Waiting({
  connection,
  way,
  username,
  onCancel
}: {
  connection: ChannelConnection
  way: Way
  username: string
  onCancel: () => void
}): JSX.Element {
  const t = useTranslations('Bots.channels.connect.channel')
  const chat = way === 'new'
  const url = chat ? botChatUrl(username) : addToChannelUrl(username)
  return (
    <div className="grid gap-3">
      <p className="text-sm">{t(chat ? 'newSteps' : 'haveSteps', { username })}</p>
      <div className="flex flex-wrap items-center gap-4">
        <Button asChild className="h-auto min-h-9 whitespace-normal">
          <a href={url} target="_blank" rel="noreferrer">
            {t(chat ? 'openChat' : 'add')}
          </a>
        </Button>
        <div className="hidden md:block">
          <QrCode text={url} label={t('qr')} />
        </div>
      </div>
      <Button asChild variant="ghost" className="h-auto min-h-9 w-fit whitespace-normal px-0 underline">
        <a href={chat ? addToChannelUrl(username) : botChatUrl(username)} target="_blank" rel="noreferrer">
          {t(chat ? 'add' : 'openChatInstead')}
        </a>
      </Button>
      {connection.problem !== undefined && (
        <p role="alert" className="text-sm text-destructive">
          {t(`problem.${connection.problem}`)}
        </p>
      )}
      <p role="status" className="text-sm text-muted-foreground">
        {t('waiting')}
      </p>
      <Button type="button" variant="ghost" className="w-fit" onClick={onCancel}>
        {t('cancel')}
      </Button>
    </div>
  )
}

/** A channel that another bot of the user posts to: connected only on their word. */
function Shared({
  connection,
  pending,
  onConfirm,
  onCancel
}: {
  connection: ChannelConnection
  pending: boolean
  onConfirm: () => void
  onCancel: () => void
}): JSX.Element {
  const t = useTranslations('Bots.channels.connect.channel')
  return (
    <div className="grid gap-3">
      <p role="alert" className="text-sm wrap-anywhere">
        {t('shared', { channel: connection.channel?.title ?? '', bots: connection.sharedWith?.join(', ') ?? '' })}
      </p>
      <div className="flex flex-wrap gap-3">
        <Button type="button" disabled={pending} onClick={onConfirm}>
          <PendingLabel pending={pending} label={t('anyway')} pendingLabel={t('working')} />
        </Button>
        <Button type="button" variant="outline" onClick={onCancel}>
          {t('another')}
        </Button>
      </div>
    </div>
  )
}

/** The channel that was connected, by its picture and its name, with the way to choose another. */
function Connected({
  connection,
  bot,
  onChanged,
  connecting
}: {
  connection: ChannelConnection
  bot: Bot
  onChanged: (bot: Bot) => void
  connecting: ConnectionOfPage
}): JSX.Element {
  const t = useTranslations('Bots.channels.connect.channel')
  const [api] = useState(() => createApiClient())
  const [pending, setPending] = useState(false)
  const [failure, setFailure] = useState<Failure | null>(null)
  const { channel } = connection

  const chooseAnother = async (): Promise<void> => {
    setPending(true)
    setFailure(null)
    const { configuration, version } = bot
    const destinations = configuration.destinations.filter((other) => other.channel !== channel?.address)
    try {
      const { data, error } = await api.PUT('/bots/{botId}', {
        params: { path: { botId: bot.id } },
        body: { version, configuration: { ...configuration, destinations } }
      })
      if (data) {
        onChanged(data)
        await connecting.cancel()
      } else setFailure(failureOf(error))
    } catch {
      setFailure(NETWORK_FAILURE)
    }
    setPending(false)
  }

  return (
    <div className="grid gap-3">
      <div className="flex min-w-0 items-center gap-3">
        {channel?.photo !== undefined && (
          // A data URL of Telegram's small picture: nothing for Next's images to serve
          // eslint-disable-next-line @next/next/no-img-element
          <img src={channel.photo} alt="" width={48} height={48} className="size-12 shrink-0 rounded-full" />
        )}
        <p role="status" className="text-sm font-medium wrap-anywhere">
          {t('connected', { channel: channel?.title ?? '' })}
        </p>
      </div>
      <Button type="button" variant="outline" className="w-fit" disabled={pending} onClick={() => void chooseAnother()}>
        <PendingLabel pending={pending} label={t('another')} pendingLabel={t('working')} />
      </Button>
      <FormFailure failure={failure} />
    </div>
  )
}
