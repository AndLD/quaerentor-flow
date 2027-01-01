'use client'

import { admitNextSchema, type AdmissionPreview, type AdmissionResult, type WaitlistGroup } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { TextField } from '@/components/account/text-field'
import { type Column, DataTable } from '@/components/data/data-table'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { useZonedTime } from '@/lib/time/use-zoned-time'

/** The text of the number as the contract has it: digits are a number, anything else is left for the schema to refuse. */
const numberOf = (text: string): number | string => {
  const trimmed = text.trim()
  return /^\d+$/.test(trimmed) ? Number(trimmed) : trimmed
}

/**
 * Lets in the next people of the waiting list by a number (task 13.16), the longest-waiting first: the number, then what it would do with the
 * emails of those it lets in, then one press. Beside it stand the groups let in so far, to see when to let in the next.
 */
export function AdmitNextCard({
  groups,
  canAdmit,
  timeZone,
  onAdmitted
}: {
  groups: readonly WaitlistGroup[]
  canAdmit: boolean
  timeZone: string
  onAdmitted: (result: AdmissionResult) => void
}): JSX.Element {
  const t = useTranslations('AdminSignUp')
  return (
    <SettingsCard id="admit-next" title={t('admitTitle')} lead={canAdmit ? t('admitLead') : t('groupsLead')}>
      {canAdmit && <AdmitForm onAdmitted={onAdmitted} />}
      <GroupsTable groups={groups} timeZone={timeZone} />
    </SettingsCard>
  )
}

/** The number, what it would let in, and the press that lets them in. */
function AdmitForm({ onAdmitted }: { onAdmitted: (result: AdmissionResult) => void }): JSX.Element {
  const t = useTranslations('AdminSignUp')
  const [api] = useState(() => createApiClient())
  const [count, setCount] = useState('')
  const [preview, setPreview] = useState<AdmissionPreview | null>(null)
  const [result, setResult] = useState<AdmissionResult | null>(null)
  const ask = useApiForm({
    schema: admitNextSchema,
    send: (body) => api.POST('/admin/signup/waiting/preview', { body }),
    onSuccess: (_body, answer) => {
      setResult(null)
      setPreview(answer)
    }
  })
  const admit = useApiForm({
    schema: admitNextSchema,
    send: (body) => api.POST('/admin/signup/waiting/admission', { body }),
    onSuccess: (_body, answer) => {
      setPreview(null)
      setCount('')
      setResult(answer)
      onAdmitted(answer)
    }
  })
  return (
    <div className="grid gap-4">
      <form
        noValidate
        className="grid gap-3"
        onSubmit={(event) => {
          event.preventDefault()
          setPreview(null)
          setResult(null)
          void ask.run({ count: numberOf(count) })
        }}
      >
        <TextField
          name="count"
          inputMode="numeric"
          label={t('admitCount')}
          hint={t('admitHint')}
          value={count}
          error={ask.invalid.includes('count') ? t('admitError') : undefined}
          onChange={(event) => {
            setCount(event.target.value)
          }}
        />
        <div>
          <Button type="submit" disabled={ask.pending}>
            <PendingLabel pending={ask.pending} label={t('admit')} pendingLabel={t('working')} />
          </Button>
        </div>
        <FormFailure failure={ask.failure} />
      </form>
      {preview !== null && (
        <Question
          preview={preview}
          pending={admit.pending}
          onConfirm={() => {
            void admit.run({ count: preview.requested })
          }}
          onCancel={() => {
            setPreview(null)
          }}
        />
      )}
      <FormFailure failure={admit.failure} />
      {result !== null && <Outcome result={result} />}
    </div>
  )
}

/** What the number would do, before anything happens: how many, who, and the press. */
function Question({
  preview,
  pending,
  onConfirm,
  onCancel
}: {
  preview: AdmissionPreview
  pending: boolean
  onConfirm: () => void
  onCancel: () => void
}): JSX.Element {
  const t = useTranslations('AdminSignUp')
  const { letIn, people } = preview
  return (
    <section aria-label={t('questionLabel')} className="grid gap-3 rounded-xl border bg-card p-4">
      {letIn === 0 ? (
        <p className="text-sm">{t('nobodyToLetIn')}</p>
      ) : (
        <>
          <p className="text-sm font-medium">{t('question', { count: letIn })}</p>
          {preview.everyone && (
            <p className="text-sm">{t('everyone', { requested: preview.requested, count: letIn })}</p>
          )}
          <ul className="grid gap-1 text-sm [overflow-wrap:anywhere]">
            {people.map((person) => (
              <li key={person.id}>{person.email ?? person.id}</li>
            ))}
          </ul>
          {letIn > people.length && (
            <p className="text-sm text-muted-foreground">{t('andMore', { count: letIn - people.length })}</p>
          )}
        </>
      )}
      {preview.passedOver > 0 && (
        <p className="text-sm text-muted-foreground">{t('passedOver', { count: preview.passedOver })}</p>
      )}
      <div className="flex flex-wrap gap-2">
        {letIn > 0 && (
          <Button disabled={pending} onClick={onConfirm}>
            <PendingLabel pending={pending} label={t('letIn', { count: letIn })} pendingLabel={t('working')} />
          </Button>
        )}
        <Button variant="outline" onClick={onCancel}>
          {t('cancel')}
        </Button>
      </div>
    </section>
  )
}

/** What a number did: how many were let in, who could not be, and how many another admin let in first. */
function Outcome({ result }: { result: AdmissionResult }): JSX.Element {
  const t = useTranslations('AdminSignUp')
  return (
    <div role="status" className="grid gap-2 text-sm">
      <p>{t('admitted', { count: result.admitted })}</p>
      {result.taken > 0 && <p className="text-muted-foreground">{t('taken', { count: result.taken })}</p>}
      {result.failed.length > 0 && (
        <div className="grid gap-1">
          <p className="font-medium">{t('failed', { count: result.failed.length })}</p>
          <ul className="grid gap-1 [overflow-wrap:anywhere]">
            {result.failed.map((person) => (
              <li key={person.id}>{person.email ?? person.id}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

/** The groups let in so far, the newest first, with what their people did. */
function GroupsTable({ groups, timeZone }: { groups: readonly WaitlistGroup[]; timeZone: string }): JSX.Element {
  const t = useTranslations('AdminSignUp')
  const zoned = useZonedTime(timeZone)
  if (groups.length === 0) return <p className="text-sm text-muted-foreground">{t('noGroups')}</p>
  const columns: [Column<WaitlistGroup>, ...Column<WaitlistGroup>[]] = [
    { key: 'day', heading: t('groupColumns.day'), cell: (group) => zoned.day(group.admittedAt) },
    { key: 'size', heading: t('groupColumns.size'), cell: (group) => group.size },
    {
      key: 'firstPost',
      heading: t('groupColumns.firstPost'),
      cell: (group) => t('outOf', { count: group.firstPost, size: group.size })
    },
    {
      key: 'realWork',
      heading: t('groupColumns.realWork'),
      cell: (group) => t('outOf', { count: group.realWork, size: group.size })
    }
  ]
  return <DataTable label={t('groupsTitle')} columns={columns} rows={groups} rowKey={(group) => group.id} />
}
