'use client'

import { type AdminBot, type AdminBotList, adminBotSearchSchema } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { SearchButton } from '@/components/account/search-button'
import { TextField } from '@/components/account/text-field'
import { type Column, DataTable } from '@/components/data/data-table'
import { Button } from '@/components/ui/button'
import { Link } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { PendingLabel } from '@/components/account/pending-label'
import { useZonedTime } from '@/lib/time/use-zoned-time'

/** The bots of every user: a search by the bot's name, its owner's email or an id, and the list the newest first, a page at a time. */
export function BotsPanel({ first, timeZone }: { first: AdminBotList; timeZone: string }): JSX.Element {
  const t = useTranslations('AdminBots')
  const zoned = useZonedTime(timeZone)
  const [api] = useState(() => createApiClient())
  const [search, setSearch] = useState('')
  // The search that the list below answers: "show more" asks for the next page of it, not of what is being typed
  const [searched, setSearched] = useState<string | undefined>('')
  const [list, setList] = useState(first)
  const found = useApiForm({
    schema: adminBotSearchSchema,
    send: (body) => api.POST('/admin/bots/search', { body }),
    onSuccess: ({ search: asked }, answer) => {
      setSearched(asked)
      setList(answer)
    }
  })
  const more = useApiForm({
    schema: adminBotSearchSchema,
    send: (body) => api.POST('/admin/bots/search', { body }),
    onSuccess: (_body, answer) => {
      setList((current) => ({ bots: [...current.bots, ...answer.bots], next: answer.next }))
    }
  })
  const columns: [Column<AdminBot>, ...Column<AdminBot>[]] = [
    { key: 'name', heading: t('columns.name'), cell: (bot) => bot.name },
    { key: 'owner', heading: t('columns.owner'), address: true, cell: (bot) => bot.owner.email ?? t('noEmail') },
    {
      key: 'state',
      heading: t('columns.state'),
      cell: (bot) => (
        <>
          {t(`state.${bot.state}`)}
          {bot.pauseReason !== undefined && `, ${t(`pausedBy.${bot.pauseReason}`)}`}
        </>
      )
    },
    {
      key: 'created',
      heading: t('columns.created'),
      cell: (bot) => zoned.day(bot.createdAt)
    },
    {
      key: 'actions',
      heading: t('columns.actions'),
      actions: true,
      cell: (bot) => (
        <Button asChild variant="outline" size="sm">
          <Link href={`/admin/bots/${bot.id}`} aria-label={t('openBot', { name: bot.name })}>
            {t('open')}
          </Link>
        </Button>
      )
    }
  ]
  return (
    <div className="grid gap-6">
      <form
        noValidate
        role="search"
        className="grid gap-3"
        onSubmit={(event) => {
          event.preventDefault()
          void found.run({ search })
        }}
      >
        <TextField
          action={<SearchButton pending={found.pending} label={t('search')} pendingLabel={t('searching')} />}
          name="search"
          type="search"
          label={t('searchLabel')}
          autoComplete="off"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value)
          }}
        />
        <FormFailure failure={found.failure} />
      </form>
      {list.bots.length === 0 ? (
        <p className="text-muted-foreground">{t('none')}</p>
      ) : (
        <DataTable label={t('table')} columns={columns} rows={list.bots} rowKey={(bot) => bot.id} />
      )}
      {list.next !== null && (
        <div className="grid gap-2">
          <Button
            variant="outline"
            disabled={more.pending}
            onClick={() => {
              void more.run({ search: searched, after: list.next })
            }}
          >
            <PendingLabel pending={more.pending} label={t('more')} pendingLabel={t('loading')} />
          </Button>
          <FormFailure failure={more.failure} />
        </div>
      )}
    </div>
  )
}
