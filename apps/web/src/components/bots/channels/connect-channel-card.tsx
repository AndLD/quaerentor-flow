'use client'

import type { Bot } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useCallback, useState } from 'react'
import { PendingLabel } from '@/components/account/pending-label'
import { StartLink } from '@/components/settings/telegram-card'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { createApiClient } from '@/lib/api/client'
import { useTelegramLink } from '@/lib/telegram/use-telegram-link'
import { useUserTelegramBots } from '@/lib/telegram/use-user-telegram-bots'
import { LinkChannelStep } from './link-channel-step'
import { TelegramBotStep } from './telegram-bot-step'

/**
 * A channel connected by Telegram itself (task 21.10): the user's Telegram account joined, a bot of theirs made or pasted, and the channel it
 * is added to, with nothing copied from one place to another. Nothing is shown where the service has no Telegram bot. The second guide
 * (21.6) and the bot's page of channels show it.
 */
export function ConnectChannelCard({
  bot,
  onChanged
}: {
  bot: Bot
  onChanged: (bot: Bot) => void
}): JSX.Element | null {
  const t = useTranslations('Bots.channels.connect')
  const [api] = useState(() => createApiClient())
  const telegram = useUserTelegramBots()
  const [chosen, setChosen] = useState<string>()
  const { read } = telegram
  const joined = useCallback(() => {
    void read()
  }, [read])
  const link = useTelegramLink(joined)
  const botId = bot.id
  const connected = useCallback(() => {
    void api
      .GET('/bots/{botId}', { params: { path: { botId } } })
      .then(({ data }) => {
        if (data) onChanged(data)
      })
      .catch(() => undefined)
  }, [api, botId, onChanged])

  const { state } = telegram
  if (state?.manager === undefined) return null
  const selected =
    state.bots.find((one) => one.id === (chosen ?? telegram.made))?.id ?? state.bots[state.bots.length - 1]?.id
  return (
    <SettingsCard title={t('title')} lead={t('lead')}>
      {state.joined ? (
        <>
          <TelegramBotStep
            telegram={telegram}
            manager={state.manager}
            suggestedName={bot.name}
            selected={selected}
            onSelect={setChosen}
          />
          {selected !== undefined && (
            <LinkChannelStep
              bot={bot}
              telegramBots={state.bots}
              selected={selected}
              onConnected={connected}
              onChanged={onChanged}
            />
          )}
        </>
      ) : (
        <div className="grid gap-3">
          <p className="text-sm">{t('join')}</p>
          {link.waiting && link.url !== undefined ? (
            <StartLink url={link.url} />
          ) : (
            <Button
              type="button"
              className="h-auto min-h-9 w-fit max-w-full whitespace-normal"
              disabled={link.pending}
              onClick={() => void link.join(link.taken)}
            >
              <PendingLabel
                pending={link.pending}
                label={t(link.taken ? 'move' : 'joinButton')}
                pendingLabel={t('working')}
              />
            </Button>
          )}
          {(link.failed || link.ended) && (
            <p role="alert" className="text-sm text-destructive">
              {t('joinFailed')}
            </p>
          )}
        </div>
      )}
    </SettingsCard>
  )
}
