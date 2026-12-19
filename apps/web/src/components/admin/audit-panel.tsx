'use client'

import {
  AUDIT_ACTIONS,
  type AuditAction,
  type AuditEntry,
  type AuditList,
  type AuditSearch,
  auditSearchSchema
} from '@quaerentor/contracts'
import { useFormatter, useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { SearchButton } from '@/components/account/search-button'
import { SelectField } from '@/components/account/select-field'
import { TextField } from '@/components/account/text-field'
import { type Column, DataTable } from '@/components/data/data-table'
import { Button } from '@/components/ui/button'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'

/** The key of an action's label: a dot would be a level of the message catalogue. */
const labelKey = (action: string): string => action.replace('.', '_')

const isKnown = (action: string): action is AuditAction => (AUDIT_ACTIONS as readonly string[]).includes(action)

/** The filter as the API takes it: a field left empty is no filter. */
const filterOf = (action: string, admin: string, target: string): AuditSearch => ({
  ...(isKnown(action) && { action }),
  ...(admin.trim() !== '' && { admin: admin.trim() }),
  ...(target.trim() !== '' && { target: target.trim() })
})

/** The audit log: a filter by the action, the admin and the object, and the entries the newest first, a page at a time. */
export function AuditPanel({ first }: { first: AuditList }): JSX.Element {
  const t = useTranslations('AdminAudit')
  const format = useFormatter()
  const [api] = useState(() => createApiClient())
  const [action, setAction] = useState('')
  const [admin, setAdmin] = useState('')
  const [target, setTarget] = useState('')
  // The filter that the list below answers: "show more" asks for the next page of it, not of what is being typed
  const [filtered, setFiltered] = useState<AuditSearch>({})
  const [list, setList] = useState(first)
  const found = useApiForm({
    schema: auditSearchSchema,
    send: (body) => api.POST('/admin/audit/search', { body }),
    onSuccess: (body, answer) => {
      setFiltered(body)
      setList(answer)
    }
  })
  const more = useApiForm({
    schema: auditSearchSchema,
    send: (body) => api.POST('/admin/audit/search', { body }),
    onSuccess: (_body, answer) => {
      setList((current) => ({ entries: [...current.entries, ...answer.entries], next: answer.next }))
    }
  })
  const columns: [Column<AuditEntry>, ...Column<AuditEntry>[]] = [
    {
      key: 'at',
      heading: t('columns.at'),
      cell: (entry) =>
        format.dateTime(new Date(entry.at), { dateStyle: 'medium', timeStyle: 'medium', timeZone: 'UTC' })
    },
    {
      key: 'admin',
      heading: t('columns.admin'),
      cell: (entry) => (entry.actor === null ? t('server') : (entry.actor.email ?? entry.actor.id))
    },
    {
      key: 'action',
      heading: t('columns.action'),
      cell: (entry) => (isKnown(entry.action) ? t(`actions.${labelKey(entry.action)}`) : entry.action)
    },
    {
      key: 'target',
      heading: t('columns.target'),
      cell: ({ target: of }) => `${of.type} ${of.email ?? of.id ?? ''}`.trim()
    },
    {
      key: 'change',
      heading: t('columns.change'),
      cell: ({ change }) =>
        Object.keys(change).length === 0 ? '—' : <code className="text-xs break-all">{JSON.stringify(change)}</code>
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
          void found.run(filterOf(action, admin, target))
        }}
      >
        <SelectField
          name="action"
          label={t('actionLabel')}
          value={action}
          onChange={(event) => {
            setAction(event.target.value)
          }}
        >
          <option value="">{t('anyAction')}</option>
          {AUDIT_ACTIONS.map((known) => (
            <option key={known} value={known}>
              {t(`actions.${labelKey(known)}`)}
            </option>
          ))}
        </SelectField>
        <TextField
          name="admin"
          label={t('adminLabel')}
          autoComplete="off"
          value={admin}
          onChange={(event) => {
            setAdmin(event.target.value)
          }}
        />
        <TextField
          action={<SearchButton pending={found.pending} label={t('filter')} pendingLabel={t('filtering')} />}
          name="target"
          label={t('targetLabel')}
          autoComplete="off"
          value={target}
          onChange={(event) => {
            setTarget(event.target.value)
          }}
        />
        <FormFailure failure={found.failure} />
      </form>
      {list.entries.length === 0 ? (
        <p className="text-muted-foreground">{t('none')}</p>
      ) : (
        <DataTable label={t('table')} columns={columns} rows={list.entries} rowKey={(entry) => entry.id} />
      )}
      {list.next !== null && (
        <div className="grid gap-2">
          <Button
            variant="outline"
            disabled={more.pending}
            onClick={() => {
              void more.run({ ...filtered, after: list.next ?? undefined })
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
