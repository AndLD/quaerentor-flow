'use client'

import { type AdminUser, type AdminUserList, userSearchSchema } from '@quaerentor/contracts'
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

/** The users of the service: a search by email, name or id, and the list the newest first, a page at a time. */
export function UsersPanel({ first, timeZone }: { first: AdminUserList; timeZone: string }): JSX.Element {
  const t = useTranslations('AdminUsers')
  const zoned = useZonedTime(timeZone)
  const [api] = useState(() => createApiClient())
  const [search, setSearch] = useState('')
  // The search that the list below answers: "show more" asks for the next page of it, not of what is being typed
  const [searched, setSearched] = useState('')
  const [list, setList] = useState(first)
  const found = useApiForm({
    schema: userSearchSchema,
    send: (body) => api.POST('/admin/users/search', { body }),
    onSuccess: ({ search: asked = '' }, answer) => {
      setSearched(asked)
      setList(answer)
    }
  })
  const more = useApiForm({
    schema: userSearchSchema,
    send: (body) => api.POST('/admin/users/search', { body }),
    onSuccess: (_body, answer) => {
      setList((current) => ({ users: [...current.users, ...answer.users], next: answer.next }))
    }
  })
  const columns: [Column<AdminUser>, ...Column<AdminUser>[]] = [
    { key: 'email', heading: t('columns.email'), cell: (user) => user.email ?? t('noEmail') },
    { key: 'name', heading: t('columns.name'), cell: (user) => user.name ?? '—' },
    { key: 'access', heading: t('columns.access'), cell: (user) => t(`access.${user.access}`) },
    { key: 'plan', heading: t('columns.plan'), cell: (user) => user.plan },
    {
      key: 'registered',
      heading: t('columns.registered'),
      cell: (user) => zoned.day(user.createdAt)
    },
    { key: 'admin', heading: t('columns.admin'), cell: (user) => t(user.admin ? 'yes' : 'no') },
    {
      key: 'actions',
      heading: t('columns.actions'),
      actions: true,
      cell: (user) => (
        <Button asChild variant="outline" size="sm">
          <Link href={`/admin/users/${user.id}`} aria-label={t('openUser', { name: user.email ?? user.id })}>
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
      {list.users.length === 0 ? (
        <p className="text-muted-foreground">{t('none')}</p>
      ) : (
        <DataTable label={t('table')} columns={columns} rows={list.users} rowKey={(user) => user.id} />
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
