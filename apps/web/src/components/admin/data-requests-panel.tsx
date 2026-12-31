'use client'

import {
  type BlockedDomain,
  type BlockedDomainList,
  type DataRequestHost,
  type DataRequestHostList,
  type DataRequestProblem,
  blockDomainSchema
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { SubmitButton } from '@/components/account/submit-button'
import { TextField } from '@/components/account/text-field'
import { type Column, DataTable } from '@/components/data/data-table'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { useZonedTime } from '@/lib/time/use-zoned-time'

/** The key of a reason's label: a dash would be read as a word break in a key of the message catalogue. */
const reasonKey = (reason: string): string => reason.replace(/-/g, '_')

/**
 * The users' data requests (task 13.10): the outside domains their requests called in the last 30 days with the failures and the refusals of
 * each, and the global block list of domains. An admin who only blocks sees the list alone; one who only views, the domains alone.
 */
export function DataRequestsPanel({
  hosts,
  blocked,
  canBlock,
  timeZone
}: {
  hosts: DataRequestHostList | null
  blocked: BlockedDomainList
  canBlock: boolean
  timeZone: string
}): JSX.Element {
  const [api] = useState(() => createApiClient())
  const [shown, setShown] = useState(hosts)
  const [list, setList] = useState(blocked)
  /** The list changed: the domains are read again, since each one says whether it is blocked now. */
  const changed = async (next: BlockedDomainList): Promise<void> => {
    setList(next)
    if (shown === null) return
    const { data } = await api.GET('/admin/data-requests')
    if (data !== undefined) setShown(data)
  }
  return (
    <div className="grid gap-6">
      {shown !== null && <HostsCard hosts={shown} canBlock={canBlock} timeZone={timeZone} onBlocked={changed} />}
      <BlockListCard list={list} canBlock={canBlock} timeZone={timeZone} onChanged={changed} />
    </div>
  )
}

/** The domains called, the ones with the most problems first, each with how its calls went and its last problem. */
function HostsCard({
  hosts,
  canBlock,
  timeZone,
  onBlocked
}: {
  hosts: DataRequestHostList
  canBlock: boolean
  timeZone: string
  onBlocked: (list: BlockedDomainList) => Promise<void>
}): JSX.Element {
  const t = useTranslations('AdminDataRequests')
  const [onlyProblems, setOnlyProblems] = useState(false)
  const rows = onlyProblems ? hosts.hosts.filter((host) => host.failures + host.refusals > 0) : hosts.hosts
  const columns: [Column<DataRequestHost>, ...Column<DataRequestHost>[]] = [
    {
      key: 'host',
      heading: t('columns.host'),
      address: true,
      cell: (host) => (
        <>
          {host.host}
          {host.blocked && <span className="block text-xs font-medium text-destructive">{t('blockedNow')}</span>}
        </>
      )
    },
    { key: 'calls', heading: t('columns.calls'), cell: (host) => host.calls },
    { key: 'failures', heading: t('columns.failures'), cell: (host) => host.failures },
    { key: 'refusals', heading: t('columns.refusals'), cell: (host) => host.refusals },
    {
      key: 'problem',
      heading: t('columns.problem'),
      cell: (host) => (host.lastProblem === null ? '—' : <LastProblem problem={host.lastProblem} timeZone={timeZone} />)
    },
    ...(canBlock
      ? [
          {
            key: 'actions',
            heading: t('columns.actions'),
            actions: true,
            cell: (host: DataRequestHost) =>
              host.blocked ? null : <BlockHost host={host.host} onBlocked={onBlocked} />
          }
        ]
      : [])
  ]
  return (
    <SettingsCard id="domains" title={t('hostsTitle')} lead={t('hostsLead', { days: hosts.days })}>
      {hosts.hosts.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('noCalls')}</p>
      ) : (
        <>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={onlyProblems}
              onChange={(event) => {
                setOnlyProblems(event.target.checked)
              }}
            />
            {t('onlyProblems')}
          </label>
          {rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('noProblems')}</p>
          ) : (
            <DataTable label={t('hostsTitle')} columns={columns} rows={rows} rowKey={(host) => host.host} />
          )}
          {hosts.total > hosts.hosts.length && (
            <p className="text-sm text-muted-foreground">
              {t('firstOf', { shown: hosts.hosts.length, total: hosts.total })}
            </p>
          )}
        </>
      )}
    </SettingsCard>
  )
}

/** What the last problem of a domain was and when, in words. */
function LastProblem({ problem, timeZone }: { problem: DataRequestProblem; timeZone: string }): JSX.Element {
  const t = useTranslations('AdminDataRequests')
  const zoned = useZonedTime(timeZone)
  return (
    <>
      {t(`kinds.${problem.kind}`)}: {t(`reasons.${reasonKey(problem.reason)}`, { status: problem.status ?? 0 })},{' '}
      {zoned.timeToSecond(problem.at)}
    </>
  )
}

/** The button that blocks a domain of the list above, after a confirmation. */
function BlockHost({
  host,
  onBlocked
}: {
  host: string
  onBlocked: (list: BlockedDomainList) => Promise<void>
}): JSX.Element {
  const t = useTranslations('AdminDataRequests')
  const [api] = useState(() => createApiClient())
  const [confirming, setConfirming] = useState(false)
  const form = useApiForm({
    schema: blockDomainSchema,
    send: (body) => api.POST('/admin/data-requests/blocked', { body }),
    onSuccess: (_body, list) => onBlocked(list)
  })
  if (!confirming) {
    return (
      <Button
        variant="outline"
        size="sm"
        aria-label={t('blockHost', { host })}
        onClick={() => {
          setConfirming(true)
        }}
      >
        {t('block')}
      </Button>
    )
  }
  return (
    <div className="grid gap-2">
      <p className="text-sm [overflow-wrap:anywhere]">{t('confirmBlock', { host })}</p>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="destructive"
          size="sm"
          className="h-auto min-h-9 max-w-full min-w-0 whitespace-normal [overflow-wrap:anywhere]"
          disabled={form.pending}
          onClick={() => {
            void form.run({ domain: host })
          }}
        >
          <PendingLabel pending={form.pending} label={t('blockNow', { host })} pendingLabel={t('working')} />
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setConfirming(false)
          }}
        >
          {t('cancel')}
        </Button>
      </div>
      <FormFailure failure={form.failure} />
      {form.invalid.includes('domain') && (
        <p role="alert" className="text-sm text-destructive">
          {t('domainError')}
        </p>
      )}
    </div>
  )
}

/** The global block list: what no data request reaches, a domain to add to it, and each to take off. */
function BlockListCard({
  list,
  canBlock,
  timeZone,
  onChanged
}: {
  list: BlockedDomainList
  canBlock: boolean
  timeZone: string
  onChanged: (list: BlockedDomainList) => Promise<void>
}): JSX.Element {
  const t = useTranslations('AdminDataRequests')
  const zoned = useZonedTime(timeZone)
  const [api] = useState(() => createApiClient())
  const [domain, setDomain] = useState('')
  const form = useApiForm({
    schema: blockDomainSchema,
    send: (body) => api.POST('/admin/data-requests/blocked', { body }),
    onSuccess: async (_body, next) => {
      setDomain('')
      await onChanged(next)
    }
  })
  const columns: [Column<BlockedDomain>, ...Column<BlockedDomain>[]] = [
    { key: 'domain', heading: t('columns.domain'), address: true, cell: (blocked) => blocked.domain },
    { key: 'since', heading: t('columns.since'), cell: (blocked) => zoned.day(blocked.blockedAt) },
    ...(canBlock
      ? [
          {
            key: 'actions',
            heading: t('columns.actions'),
            actions: true,
            cell: (blocked: BlockedDomain) => <UnblockDomain domain={blocked.domain} onChanged={onChanged} />
          }
        ]
      : [])
  ]
  return (
    <SettingsCard title={t('listTitle')} lead={t('listLead')}>
      {canBlock && (
        <form
          noValidate
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault()
            void form.run({ domain })
          }}
        >
          <TextField
            name="domain"
            label={t('domainLabel')}
            hint={t('domainHint')}
            autoComplete="off"
            value={domain}
            error={form.invalid.includes('domain') ? t('domainError') : undefined}
            onChange={(event) => {
              setDomain(event.target.value)
            }}
          />
          <SubmitButton pending={form.pending} label={t('add')} pendingLabel={t('adding')} />
          <FormFailure failure={form.failure} />
        </form>
      )}
      {list.domains.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('nothingBlocked')}</p>
      ) : (
        <DataTable label={t('listTitle')} columns={columns} rows={list.domains} rowKey={(blocked) => blocked.domain} />
      )}
    </SettingsCard>
  )
}

/** Takes a domain off the block list. */
function UnblockDomain({
  domain,
  onChanged
}: {
  domain: string
  onChanged: (list: BlockedDomainList) => Promise<void>
}): JSX.Element {
  const t = useTranslations('AdminDataRequests')
  const [api] = useState(() => createApiClient())
  const form = useApiForm({
    schema: z.object({}),
    send: () => api.DELETE('/admin/data-requests/blocked/{domain}', { params: { path: { domain } } }),
    onSuccess: (_body, next) => onChanged(next)
  })
  return (
    <div className="grid gap-2">
      <Button
        variant="outline"
        size="sm"
        aria-label={t('unblockFor', { domain })}
        disabled={form.pending}
        onClick={() => {
          void form.run({})
        }}
      >
        <PendingLabel pending={form.pending} label={t('unblock')} pendingLabel={t('working')} />
      </Button>
      <FormFailure failure={form.failure} />
    </div>
  )
}
