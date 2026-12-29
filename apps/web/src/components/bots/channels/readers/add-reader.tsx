'use client'

import {
  type AdminReader,
  ADMIN_READER_STATE,
  type Bot,
  DESTINATION_MODE,
  readerSearchSchema
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useEffect, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { SearchButton } from '@/components/account/search-button'
import { TextField } from '@/components/account/text-field'
import { Button } from '@/components/ui/button'
import { createApiClient } from '@/lib/api/client'
import { isDigest, withDigest } from '@/lib/bots/digest'
import { useApiForm } from '@/lib/forms/use-api-form'
import { useLanguageNames } from './use-language-names'

const ONE = z.object({ telegramId: z.string() })

/**
 * Adds a reader to the bot from those who came by an invitation and get posts (task 27.4): a search of them, and a button for each. A person who is on the
 * bot already is not offered. The first reader of a bot that has no digest also gives it its digest, with the owner's own chat off, since the readers get
 * the digest's post.
 */
export function AddReader({
  bot,
  onAdded,
  onBotChanged
}: {
  bot: Bot
  onAdded: (reader: AdminReader) => void
  onBotChanged: (bot: Bot) => void
}): JSX.Element {
  const t = useTranslations('Bots.channels.readers')
  const admin = useTranslations('AdminReaders')
  const nameOf = useLanguageNames()
  const [api] = useState(() => createApiClient())
  const [found, setFound] = useState<readonly AdminReader[]>([])
  // Whether the first answer came, so that "no one" is not said before it
  const [loaded, setLoaded] = useState(false)
  const [more, setMore] = useState<{ at: string; id: string } | null>(null)
  const [search, setSearch] = useState('')
  // What the list answers: "more" asks for the next page of it, not of what is being typed
  const [asked, setAsked] = useState('')
  const botReaders = (people: readonly AdminReader[]): readonly AdminReader[] =>
    people.filter((person) => !person.bots.some((held) => held.id === bot.id))
  const looking = useApiForm({
    schema: readerSearchSchema,
    send: (body) => api.POST('/admin/readers/search', { body }),
    onSuccess: (body, answer) => {
      setAsked(body.search ?? '')
      setLoaded(true)
      setFound((current) =>
        body.after === undefined ? botReaders(answer.readers) : [...current, ...botReaders(answer.readers)]
      )
      setMore(answer.next)
    }
  })
  const add = useApiForm({
    schema: ONE,
    send: async ({ telegramId }): Promise<{ data?: AdminReader; error?: unknown }> => {
      const { configuration, version } = bot
      // The readers get the digest's post, so the bot has a digest, and its owner's own chat is off until they switch it on
      if (!configuration.destinations.some(isDigest)) {
        const ensured = await api.PUT('/bots/{botId}', {
          params: { path: { botId: bot.id } },
          body: { version, configuration: withDigest(configuration, configuration.language, DESTINATION_MODE.Off) }
        })
        if (ensured.data === undefined) return { error: ensured.error }
        onBotChanged(ensured.data)
      }
      return api.PUT('/admin/readers/{telegramId}/bots/{botId}', { params: { path: { telegramId, botId: bot.id } } })
    },
    onSuccess: (_body, reader) => {
      setFound((current) => current.filter((person) => person.telegramId !== reader.telegramId))
      onAdded(reader)
    }
  })

  const ask = (after?: { at: string; id: string }): void => {
    void looking.run({
      state: ADMIN_READER_STATE.Active,
      ...(after === undefined
        ? search.trim() !== '' && { search: search.trim() }
        : { ...(asked !== '' && { search: asked }), after })
    })
  }
  useEffect(() => {
    void looking.run({ state: ADMIN_READER_STATE.Active })
    // Once, when the form opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="grid gap-4">
      <p className="text-sm text-muted-foreground">{t('addLead')}</p>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          ask()
        }}
      >
        <TextField
          name="readerSearch"
          type="search"
          label={admin('searchLabel')}
          value={search}
          maxLength={100}
          onChange={(event) => {
            setSearch(event.target.value)
          }}
          action={<SearchButton pending={looking.pending} label={admin('filter')} pendingLabel={admin('filtering')} />}
        />
      </form>
      <FormFailure failure={looking.failure} />
      {loaded && found.length === 0 && <p className="text-sm text-muted-foreground">{t('noneToAdd')}</p>}
      {found.length > 0 && (
        <ul className="grid gap-3" aria-label={t('candidates')}>
          {found.map((person) => {
            const botLanguage = bot.configuration.language
            return (
              <li key={person.telegramId} className="grid gap-1 rounded-md border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="min-w-0 wrap-anywhere" data-selectable>
                    {person.nickname === null ? person.name : `@${person.nickname}`}
                    {person.nickname !== null && <span className="text-muted-foreground"> · {person.name}</span>}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    disabled={add.pending}
                    aria-label={t('addFor', { name: person.nickname ?? person.name })}
                    onClick={() => {
                      void add.run({ telegramId: person.telegramId })
                    }}
                  >
                    <PendingLabel pending={add.pending} label={admin('add')} pendingLabel={admin('adding')} />
                  </Button>
                </div>
                {person.language !== botLanguage && (
                  <p role="status" className="text-sm text-warning-text">
                    {admin('differs', { bot: nameOf(botLanguage), reader: nameOf(person.language) })}
                  </p>
                )}
              </li>
            )
          })}
        </ul>
      )}
      <FormFailure failure={add.failure} />
      {more !== null && (
        <div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={looking.pending}
            onClick={() => {
              ask(more)
            }}
          >
            <PendingLabel pending={looking.pending} label={admin('more')} pendingLabel={admin('loading')} />
          </Button>
        </div>
      )}
    </div>
  )
}
