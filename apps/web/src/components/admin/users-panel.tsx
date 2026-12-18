'use client'

import { type AdminUserList, userSearchSchema } from '@quaerentor/contracts'
import { useFormatter, useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { SubmitButton } from '@/components/account/submit-button'
import { TextField } from '@/components/account/text-field'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { Link } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'

/** The users of the service: a search by email, name or id, and the list the newest first, a page at a time. */
export function UsersPanel({ first }: { first: AdminUserList }): JSX.Element {
  const t = useTranslations('AdminUsers')
  const format = useFormatter()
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
          name="search"
          type="search"
          label={t('searchLabel')}
          autoComplete="off"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value)
          }}
        />
        <SubmitButton pending={found.pending} label={t('search')} pendingLabel={t('searching')} />
        <FormFailure failure={found.failure} />
      </form>
      {list.users.length === 0 ? (
        <p className="text-muted-foreground">{t('none')}</p>
      ) : (
        <ul className="grid gap-3">
          {list.users.map((user) => (
            <li key={user.id}>
              <SettingsCard title={user.email ?? t('noEmail')} lead={user.name ?? undefined}>
                <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                  <span>{t(`access.${user.access}`)}</span>
                  <span>{t('plan', { plan: user.plan })}</span>
                  <span>
                    {t('registered', {
                      date: format.dateTime(new Date(user.createdAt), { dateStyle: 'medium', timeZone: 'UTC' })
                    })}
                  </span>
                  {user.admin && <span>{t('admin')}</span>}
                </p>
                <Link
                  href={`/admin/users/${user.id}`}
                  className="text-sm underline-offset-4 hover:underline"
                  aria-label={t('openUser', { name: user.email ?? user.id })}
                >
                  {t('open')}
                </Link>
              </SettingsCard>
            </li>
          ))}
        </ul>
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
            {more.pending ? t('loading') : t('more')}
          </Button>
          <FormFailure failure={more.failure} />
        </div>
      )}
    </div>
  )
}
