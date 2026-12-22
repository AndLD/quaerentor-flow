'use client'

import {
  EMAIL_STATUS,
  type EmailLogEntry,
  type EmailLogList,
  type EmailLogSearch,
  emailLogSearchSchema,
  emailStatusSchema
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { SearchButton } from '@/components/account/search-button'
import { SelectField } from '@/components/account/select-field'
import { type Column, DataTable } from '@/components/data/data-table'
import { Button } from '@/components/ui/button'
import { Link } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { useZonedTime } from '@/lib/time/use-zoned-time'

/** The log of the emails the service sent, and what became of them: a filter by status, the newest first, a page at a time. */
export function EmailLogPanel({ first, timeZone }: { first: EmailLogList; timeZone: string }): JSX.Element {
  const t = useTranslations('AdminEmails')
  const zoned = useZonedTime(timeZone)
  const [api] = useState(() => createApiClient())
  const [status, setStatus] = useState('')
  // The filter that the list answers: "show more" asks for the next page of it, not of what is chosen now
  const [filtered, setFiltered] = useState<EmailLogSearch>({})
  const [list, setList] = useState(first)
  const found = useApiForm({
    schema: emailLogSearchSchema,
    send: (body) => api.POST('/admin/emails/search', { body }),
    onSuccess: (body, answer) => {
      setFiltered(body)
      setList(answer)
    }
  })
  const more = useApiForm({
    schema: emailLogSearchSchema,
    send: (body) => api.POST('/admin/emails/search', { body }),
    onSuccess: (_body, answer) => {
      setList((current) => ({ entries: [...current.entries, ...answer.entries], next: answer.next }))
    }
  })
  const columns: [Column<EmailLogEntry>, ...Column<EmailLogEntry>[]] = [
    {
      key: 'at',
      heading: t('columns.at'),
      cell: (entry) => zoned.timeToSecond(entry.at)
    },
    {
      key: 'user',
      heading: t('columns.user'),
      cell: ({ userId }) =>
        userId === null ? (
          t('erased')
        ) : (
          <Link href={`/admin/users/${userId}`} className="underline underline-offset-4">
            {t('open')}
          </Link>
        )
    },
    { key: 'template', heading: t('columns.template'), cell: ({ template }) => template },
    { key: 'status', heading: t('columns.status'), cell: ({ status: of }) => t(`statuses.${of}`) },
    { key: 'detail', heading: t('columns.detail'), cell: ({ detail }) => detail ?? '—' }
  ]
  const { next } = list
  return (
    <div className="grid gap-6">
      <form
        noValidate
        role="search"
        className="grid gap-3"
        onSubmit={(event) => {
          event.preventDefault()
          const chosen = emailStatusSchema.safeParse(status)
          void found.run(chosen.success ? { status: chosen.data } : {})
        }}
      >
        <SelectField
          name="status"
          label={t('statusLabel')}
          value={status}
          onChange={(event) => {
            setStatus(event.target.value)
          }}
        >
          <option value="">{t('anyStatus')}</option>
          {Object.values(EMAIL_STATUS).map((known) => (
            <option key={known} value={known}>
              {t(`statuses.${known}`)}
            </option>
          ))}
        </SelectField>
        <SearchButton pending={found.pending} label={t('filter')} pendingLabel={t('filtering')} />
        <FormFailure failure={found.failure} />
      </form>
      {list.entries.length === 0 ? (
        <p className="text-muted-foreground">{t('none')}</p>
      ) : (
        <DataTable label={t('table')} columns={columns} rows={list.entries} rowKey={(entry) => entry.id} />
      )}
      {next !== null && (
        <div className="grid gap-2">
          <Button
            variant="outline"
            disabled={more.pending}
            onClick={() => {
              void more.run({ ...filtered, after: next })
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
