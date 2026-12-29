'use client'

import {
  type AdminReader,
  type Bot,
  type BotReaders,
  ADMIN_READER_STATE,
  DESTINATION_MODE
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, type ReactNode, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { ReaderLinkForm } from '@/components/admin/readers/reader-link-form'
import { Button } from '@/components/ui/button'
import { Link } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { isDigest, withDigest } from '@/lib/bots/digest'
import { useApiForm } from '@/lib/forms/use-api-form'
import { AddReader } from './add-reader'
import { useLanguageNames } from './use-language-names'

const BUTTON = 'h-auto min-h-9 whitespace-normal'
const ONE = z.object({ telegramId: z.string() })

/** One reader of the bot: who they are, where they stand, the language of their messages with the warning where it is not the bot's, and "Take out". */
function ReaderEntry({
  bot,
  reader,
  onTakenOut
}: {
  bot: Bot
  reader: AdminReader
  onTakenOut: (telegramId: string) => void
}): JSX.Element {
  const t = useTranslations('Bots.channels.readers')
  const admin = useTranslations('AdminReaders')
  const nameOf = useLanguageNames()
  const [api] = useState(() => createApiClient())
  const form = useApiForm({
    schema: ONE,
    send: ({ telegramId }) =>
      api.DELETE('/admin/readers/{telegramId}/bots/{botId}', { params: { path: { telegramId, botId: bot.id } } }),
    onSuccess: (_body, answer) => {
      onTakenOut(answer.telegramId)
    }
  })
  const label = reader.nickname === null ? reader.name : `@${reader.nickname}`
  const botLanguage = bot.configuration.language
  return (
    <li className="grid gap-1 rounded-md border p-3" data-testid="bot-reader">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="grid min-w-0 gap-0.5 wrap-anywhere">
          <span data-selectable>{label}</span>
          {reader.nickname !== null && (
            <span className="text-sm text-muted-foreground" data-selectable>
              {reader.name}
            </span>
          )}
        </span>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className={BUTTON}
          disabled={form.pending}
          aria-label={t('takeOutFor', { name: reader.nickname ?? reader.name })}
          onClick={() => {
            void form.run({ telegramId: reader.telegramId })
          }}
        >
          <PendingLabel pending={form.pending} label={t('takeOut')} pendingLabel={admin('working')} />
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        {admin(`states.${reader.state}`)} · {nameOf(reader.language)}
      </p>
      {reader.state === ADMIN_READER_STATE.Removed && <p className="text-sm">{t('removedNote')}</p>}
      {reader.language !== botLanguage && reader.state === ADMIN_READER_STATE.Active && (
        <p role="status" className="text-sm text-warning-text">
          {admin('differs', { bot: nameOf(botLanguage), reader: nameOf(reader.language) })}
        </p>
      )}
      <FormFailure failure={form.failure} />
    </li>
  )
}

/** Why nothing goes to readers for now, in one line: the bot has no key to work on. */
function NoKeyLine({ botId }: { botId: string }): JSX.Element {
  const t = useTranslations('Bots.channels.readers')
  return (
    <p role="status" data-testid="readers-no-key" className="rounded-md border border-warning-text/40 p-2 text-sm">
      {t('noKey')}{' '}
      <Link href={`/app/bots/${botId}/keys`} className="tap-line underline underline-offset-4">
        {t('noKeyLink')}
      </Link>
    </p>
  )
}

/** Where readers have no digest to get posts through: one button gives the bot its digest, with the owner's own chat off. */
function GiveDigest({ bot, onBotChanged }: { bot: Bot; onBotChanged: (bot: Bot) => void }): JSX.Element {
  const t = useTranslations('Bots.channels.readers')
  const [api] = useState(() => createApiClient())
  const form = useApiForm({
    schema: z.object({}),
    send: () =>
      api.PUT('/bots/{botId}', {
        params: { path: { botId: bot.id } },
        body: {
          version: bot.version,
          configuration: withDigest(bot.configuration, bot.configuration.language, DESTINATION_MODE.Off)
        }
      }),
    onSuccess: (_body, answer) => {
      onBotChanged(answer)
    }
  })
  return (
    <div className="grid gap-2 rounded-md border border-warning-text/40 p-3">
      <p role="status" className="text-sm">
        {t('noDigest')}
      </p>
      <div>
        <Button type="button" size="sm" className={BUTTON} disabled={form.pending} onClick={() => void form.run({})}>
          <PendingLabel pending={form.pending} label={t('giveDigest')} pendingLabel={t('working')} />
        </Button>
      </div>
      <FormFailure failure={form.failure} />
    </div>
  )
}

/**
 * The readers of a bot, in the card of its digest (task 27.4), for the bot's owner who holds `readers.manage` alone: the list holds the owner's own chat,
 * which is on or off by its digest and may be off while the readers get the posts, and the readers with their state; a reader is added from those who came
 * by an invitation and taken out; a link for this bot is made, or the working one of its language shown again, with the language beside it. The page says
 * in one line why nothing goes to readers where the bot has no key to work on.
 */
export function BotReaderList({
  bot,
  readers,
  keyMissing,
  ownChat,
  onBotChanged
}: {
  bot: Bot
  readers: BotReaders
  /** The bot has no key of its own, of its owner's account, nor the service's, to make its posts with */
  keyMissing: boolean
  /** The owner's own chat, which is the first entry of the list */
  ownChat: ReactNode
  onBotChanged: (bot: Bot) => void
}): JSX.Element {
  const t = useTranslations('Bots.channels.readers')
  const [list, setList] = useState<readonly AdminReader[]>(readers.readers)
  const [adding, setAdding] = useState(false)
  const [linking, setLinking] = useState(false)
  const active = list.some((reader) => reader.state === ADMIN_READER_STATE.Active)
  const hasDigest = bot.configuration.destinations.some(isDigest)

  const added = (reader: AdminReader): void => {
    setList((current) => [reader, ...current.filter((held) => held.telegramId !== reader.telegramId)])
  }
  const takenOut = (telegramId: string): void => {
    setList((current) => current.filter((held) => held.telegramId !== telegramId))
  }

  return (
    <section aria-labelledby="bot-readers-title" className="grid gap-4 border-t pt-4" data-testid="bot-readers">
      <div className="grid gap-1">
        <h3 id="bot-readers-title" className="font-medium">
          {t('title')}
        </h3>
        <p className="text-sm text-muted-foreground">{t('lead')}</p>
      </div>
      {keyMissing && <NoKeyLine botId={bot.id} />}
      {active && !hasDigest && <GiveDigest bot={bot} onBotChanged={onBotChanged} />}
      <ul className="grid gap-3" aria-label={t('entries')}>
        <li className="grid gap-3 rounded-md border p-3" data-testid="own-chat-entry">
          <span className="font-medium">{t('ownChat')}</span>
          {ownChat}
        </li>
        {list.map((reader) => (
          <ReaderEntry key={reader.telegramId} bot={bot} reader={reader} onTakenOut={takenOut} />
        ))}
      </ul>
      {list.length === 0 && <p className="text-sm text-muted-foreground">{t('none')}</p>}
      {readers.more && (
        <p className="text-sm text-muted-foreground">
          {t('more', { count: list.length })}{' '}
          <Link href="/admin/readers" className="tap-line underline underline-offset-4">
            {t('allReaders')}
          </Link>
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant={adding ? 'default' : 'outline'}
          className={BUTTON}
          aria-expanded={adding}
          onClick={() => {
            setAdding(!adding)
          }}
        >
          {adding ? t('closeAdd') : t('add')}
        </Button>
        <Button
          type="button"
          variant={linking ? 'default' : 'outline'}
          className={BUTTON}
          aria-expanded={linking}
          onClick={() => {
            setLinking(!linking)
          }}
        >
          {linking ? t('closeLink') : t('copyLink')}
        </Button>
      </div>
      {adding && <AddReader bot={bot} onAdded={added} onBotChanged={onBotChanged} />}
      {linking && (
        <div className="grid gap-3">
          <p className="text-sm text-muted-foreground">{t('linkLead')}</p>
          <ReaderLinkForm
            bots={[{ id: bot.id, name: bot.name, language: bot.configuration.language }]}
            adminLanguage={readers.language}
            fixedBotId={bot.id}
            workingLinks={readers.links}
          />
        </div>
      )}
    </section>
  )
}
