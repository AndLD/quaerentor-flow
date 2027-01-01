import type { PublicChannel } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { initialsOf } from '@/components/settings/avatar'

/**
 * The Telegram channels that the owner of a bot chose to show, each with a button to join it (I-243): the channel's name and a picture of its own, which is
 * its first letters (Telegram gives the service no picture), and the button, which leads to the address of the service that counts the press and sends the
 * visitor on to the channel. The page never holds the link itself. Nothing is drawn for a bot that shows none.
 */
export function PublicBotChannels({ channels }: { channels: readonly PublicChannel[] }): JSX.Element | null {
  const t = useTranslations('PublicBot.channels')
  if (channels.length === 0) return null
  return (
    <section aria-label={t('title')} className="grid gap-2" data-testid="public-bot-channels">
      <ul className="grid gap-2">
        {channels.map(({ id, name, join }) => (
          <li
            key={id}
            className="flex min-w-0 flex-wrap items-center gap-3 rounded-lg border bg-card p-3"
            data-testid={`public-bot-channel-${id}`}
          >
            <span
              aria-hidden="true"
              className="flex size-10 shrink-0 items-center justify-center rounded-full bg-sky-600 text-sm font-semibold text-white"
            >
              {initialsOf(name.replace(/^@/, ''), null)}
            </span>
            <span className="min-w-0 flex-[1_1_9rem] text-base font-medium [overflow-wrap:anywhere]">{name}</span>
            <a
              href={join}
              rel="nofollow noopener noreferrer"
              aria-label={t('joinFor', { name })}
              className="inline-flex h-10 shrink-0 items-center rounded-md bg-sky-600 px-4 text-sm font-medium text-white hover:bg-sky-700 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              {t('join')}
            </a>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">{t('counted')}</p>
    </section>
  )
}
