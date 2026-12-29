'use client'

import type { Bot, BotReaders, UserTelegramBot } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useCallback, useState } from 'react'
import { AddChannel } from '@/components/bots/channels/add-channel'
import { DigestCard } from '@/components/bots/channels/digest-card'
import { ChannelItem } from '@/components/bots/channels/channel-item'
import { ConnectChannelCard } from '@/components/bots/channels/connect-channel-card'
import { channelsOf } from '@/lib/bots/digest'
import { SettingsCard } from '@/components/settings/settings-card'
import { useRouter } from '@/i18n/navigation'

/** The bot's channels, each with its token, and the button that opens the form that adds one. */
export function Channels({
  bot: read,
  manager = false,
  used = [],
  readers = null,
  keyMissing = false
}: {
  bot: Bot
  /** A manager of the bot, who acts under the owner's name: the digest, which goes to the owner's own chat, is not theirs to show (task I-233). */
  manager?: boolean
  /** The owner's Telegram bots that the bot uses, which a manager may connect a channel with besides their own. */
  used?: readonly UserTelegramBot[]
  /** The bot's readers, for its owner who holds `readers.manage`; none for everyone else, to whom the card is as it was before readers (task 27.4). */
  readers?: BotReaders | null
  /** The bot has no key to work on, which the readers' part says */
  keyMissing?: boolean
}): JSX.Element {
  const t = useTranslations('Bots.channels')
  const router = useRouter()
  const [bot, setBot] = useState(read)
  // A change is shown at once, and the pages that read the bot are read again
  const changed = useCallback(
    (next: Bot): void => {
      setBot(next)
      router.refresh()
    },
    [router]
  )
  const destinations = channelsOf(bot.configuration.destinations)

  return (
    <>
      <SettingsCard title={t('title')}>
        {destinations.length === 0 ? (
          <p className="text-sm">{t('none')}</p>
        ) : (
          <ul className="grid gap-6">
            {destinations.map((destination) => (
              <ChannelItem key={destination.id} bot={bot} destination={destination} onChanged={changed} />
            ))}
          </ul>
        )}
        <AddChannel bot={bot} onAdded={changed} />
      </SettingsCard>
      {!manager && <DigestCard bot={bot} onChanged={changed} readers={readers} keyMissing={keyMissing} />}
      <ConnectChannelCard bot={bot} onChanged={changed} used={used} />
    </>
  )
}
