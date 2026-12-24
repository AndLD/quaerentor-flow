'use client'

import { type AdminUser, type AdminUserList, userSearchSchema, type UserTagWithUsers } from '@quaerentor/contracts'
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
import { UserTagChips, UserTagToggle } from './user-tag-chip'
import { UserTagsManager } from './user-tags-manager'

/** A search of the list asked for by the page: it always says which tags the list is filtered by, none or some. */
const filteredSearchSchema = userSearchSchema.required({ tags: true })

/** The users of the service: a search by email, name or id, and the list the newest first, a page at a time. */
export function UsersPanel({
  first,
  timeZone,
  tags: firstTags,
  canManageTags
}: {
  first: AdminUserList
  timeZone: string
  tags: readonly UserTagWithUsers[]
  canManageTags: boolean
}): JSX.Element {
  const t = useTranslations('AdminUsers')
  const zoned = useZonedTime(timeZone)
  const [api] = useState(() => createApiClient())
  const [search, setSearch] = useState('')
  // The search that the list below answers: "show more" asks for the next page of it, not of what is being typed
  const [searched, setSearched] = useState('')
  // The tags of the service, and the ones the list is filtered by: a user must hold every one of them
  const [tags, setTags] = useState(firstTags)
  const [chosen, setChosen] = useState<readonly string[]>([])
  const [searchedTags, setSearchedTags] = useState<readonly string[]>([])
  const [list, setList] = useState(first)
  const found = useApiForm({
    schema: filteredSearchSchema,
    send: (body) => api.POST('/admin/users/search', { body }),
    onSuccess: ({ search: asked = '', tags: askedTags }, answer) => {
      setSearched(asked)
      setSearchedTags(askedTags)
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
      key: 'tags',
      heading: t('columns.tags'),
      cell: (user) => (user.tags.length === 0 ? '—' : <UserTagChips tags={user.tags} />)
    },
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
  /** Chooses or lets go of a tag of the filter, and asks for the list that the new choice gives. */
  const toggle = (tagId: string): void => {
    const next = chosen.includes(tagId) ? chosen.filter((id) => id !== tagId) : [...chosen, tagId]
    setChosen(next)
    void found.run({ search, tags: next })
  }
  return (
    <div className="grid gap-6">
      <UserTagsManager
        tags={tags}
        canManage={canManageTags}
        onChanged={(changed) => {
          setTags(changed)
          // A tag that was deleted no longer filters, and the list shows the tags as they are now
          setChosen((held) => held.filter((id) => changed.some((tag) => tag.id === id)))
          void found.run({ search: searched, tags: searchedTags.filter((id) => changed.some((tag) => tag.id === id)) })
        }}
      />
      <form
        noValidate
        role="search"
        className="grid gap-3"
        onSubmit={(event) => {
          event.preventDefault()
          void found.run({ search, tags: chosen })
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
        {tags.length > 0 && (
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm font-medium">{t('filterTags')}</legend>
            <div className="flex flex-wrap gap-2">
              {tags.map((tag) => (
                <UserTagToggle
                  key={tag.id}
                  tag={tag}
                  pressed={chosen.includes(tag.id)}
                  disabled={found.pending}
                  onToggle={() => {
                    toggle(tag.id)
                  }}
                />
              ))}
            </div>
            <p className="text-sm text-muted-foreground">{t('filterTagsHint')}</p>
          </fieldset>
        )}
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
              void more.run({ search: searched, tags: searchedTags, after: list.next })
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
