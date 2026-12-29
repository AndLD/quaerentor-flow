'use client'

import {
  ADMIN_READER_STATE,
  type Bot,
  type BotConfiguration,
  type BotReaders,
  DESTINATION_MODE,
  updateBotSchema
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useEffect, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { ChannelMode } from '@/components/bots/channels/channel-mode'
import { BotReaderList } from '@/components/bots/channels/readers/bot-readers'
import { SettingsCard } from '@/components/settings/settings-card'
import { StartLink } from '@/components/settings/telegram-card'
import { Button } from '@/components/ui/button'
import { createApiClient } from '@/lib/api/client'
import { withMode } from '@/lib/bots/channel-mode'
import { isDigest, withDigest, withoutDigest } from '@/lib/bots/digest'
import { useApiForm } from '@/lib/forms/use-api-form'
import { useTelegramLink } from '@/lib/telegram/use-telegram-link'

const BUTTON = 'h-auto min-h-9 whitespace-normal'
const RULES = ['from', 'name', 'hours', 'stop', 'key'] as const

/**
 * The digest of a bot (task 21.13): its posts sent for good to the user's private chat with the service's Telegram bot, with no channel and
 * no Telegram bot of their own. It is switched on and off here, once the chat is joined; nothing is shown where the service has no bot.
 * For the bot's owner who holds `readers.manage` (`readers`, task 27.4) the card is also the list of the bot's readers, where the owner's own chat is the
 * first entry and may be off while the readers get the posts.
 */
export function DigestCard({
  bot,
  onChanged,
  readers = null,
  keyMissing = false
}: {
  bot: Bot
  onChanged: (bot: Bot) => void
  /** The bot's readers, for its owner who may have them; none for everyone else, whose card is as it was before readers */
  readers?: BotReaders | null
  /** The bot has no key to work on, which the readers' part says in one line */
  keyMissing?: boolean
}): JSX.Element | null {
  const t = useTranslations('Bots.channels.digest')
  const [api] = useState(() => createApiClient())
  const { state, url, waiting, pending, failed, ended, join } = useTelegramLink()
  const [down, setDown] = useState(false)
  const { configuration, version } = bot
  const digest = configuration.destinations.find(isDigest)
  // A bot of readers keeps its digest while its owner's own chat is off, since the readers get the posts through it
  const forReaders = readers !== null
  const readersGet = forReaders && readers.readers.some(({ state }) => state === ADMIN_READER_STATE.Active)
  const on = digest !== undefined && !(forReaders && digest.mode === DESTINATION_MODE.Off)

  // How many readers a test post reaches, told beside its button (I-238): a number, asked of the API while the digest is in test mode
  const [readerCount, setReaderCount] = useState<number | null>(null)
  const testId = readers !== null && digest?.mode === DESTINATION_MODE.Test ? digest.id : null
  useEffect(() => {
    if (testId === null) return
    let current = true
    setReaderCount(null)
    void api
      .GET('/bots/{botId}/destinations/{destinationId}/test-post', {
        params: { path: { botId: bot.id, destinationId: testId } }
      })
      .then(({ data }) => {
        if (current) setReaderCount(data?.readers ?? 0)
      })
      .catch(() => {
        if (current) setReaderCount(0)
      })
    return () => {
      current = false
    }
  }, [api, bot.id, testId, readers])

  useEffect(() => {
    void api
      .GET('/account/telegram-bots')
      .then(({ data }) => {
        setDown(data?.managerDown === true)
      })
      .catch(() => undefined)
  }, [api])

  const change = useApiForm({
    schema: updateBotSchema,
    send: (body) => api.PUT('/bots/{botId}', { params: { path: { botId: bot.id } }, body }),
    onSuccess: (_body, answer) => {
      onChanged(answer)
    }
  })

  if (state?.available !== true) return null
  const joined = state.chat !== undefined
  // Off with readers is the digest's own mode off; with none it is no digest at all, as it always was
  const switchedOff = (): BotConfiguration =>
    readersGet && digest !== undefined
      ? withMode(configuration, digest.id, DESTINATION_MODE.Off)
      : withoutDigest(configuration)
  const switchedOn = (): BotConfiguration =>
    digest !== undefined
      ? withMode(configuration, digest.id, DESTINATION_MODE.Live)
      : withDigest(configuration, configuration.language)
  const ownChat = (
    <>
      {!joined && !waiting && <p className="text-sm">{t('notJoined')}</p>}
      {joined && <p className="text-sm font-medium">{t(on ? 'on' : 'off', { name: state.chat?.name ?? '' })}</p>}
      {/* The readers get a test post though the owner's own chat is not joined (I-238): the test is offered then too */}
      {(joined || readersGet) && digest !== undefined && (
        <ChannelMode
          bot={bot}
          destination={digest}
          name={t('name')}
          readersGet={readersGet}
          readerCount={testId === null ? 0 : readerCount}
          ownChat={joined}
          onChanged={onChanged}
        />
      )}
      {waiting && url !== undefined && <StartLink url={url} />}
      {ended && (
        <p role="status" className="text-sm">
          {t('ended')}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {!joined && !waiting && (
          <Button className={BUTTON} disabled={pending} onClick={() => void join(false)}>
            <PendingLabel pending={pending} label={t('join')} pendingLabel={t('working')} />
          </Button>
        )}
        {joined && (
          <Button
            variant={on ? 'outline' : 'default'}
            className={BUTTON}
            disabled={change.pending}
            onClick={() => void change.run({ version, configuration: on ? switchedOff() : switchedOn() })}
          >
            <PendingLabel
              pending={change.pending}
              label={t(on ? 'switchOff' : 'switchOn')}
              pendingLabel={t('working')}
            />
          </Button>
        )}
      </div>
      {failed && (
        <p role="alert" className="text-sm text-destructive">
          {t('failed')}
        </p>
      )}
      <FormFailure failure={change.failure} />
    </>
  )
  return (
    <SettingsCard title={t('title')} lead={t('lead')}>
      <ul className="grid list-disc gap-1 pl-5 text-sm">
        {RULES.map((rule) => (
          <li key={rule}>{t(`rules.${rule}`)}</li>
        ))}
      </ul>
      {down && (
        <p role="status" className="text-sm">
          {t('down')}
        </p>
      )}
      {readers === null ? (
        ownChat
      ) : (
        <BotReaderList bot={bot} readers={readers} keyMissing={keyMissing} ownChat={ownChat} onBotChanged={onChanged} />
      )}
    </SettingsCard>
  )
}
