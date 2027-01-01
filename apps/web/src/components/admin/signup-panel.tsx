'use client'

import {
  type AdmissionResult,
  LARGEST_USER_CAP,
  type SignUpSettings,
  signUpSwitchesSchema,
  type WaitingList,
  type WaitingPerson,
  type WaitlistGroup
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { z } from 'zod'
import { AdmitNextCard } from '@/components/admin/admit-next-card'
import { CheckField } from '@/components/account/check-field'
import { FormFailure } from '@/components/account/form-failure'
import { SubmitButton } from '@/components/account/submit-button'
import { TextField } from '@/components/account/text-field'
import { type Column, DataTable } from '@/components/data/data-table'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { PendingLabel } from '@/components/account/pending-label'
import { useZonedTime } from '@/lib/time/use-zoned-time'

/** What the admin who reads the page may do: set the switches and remove a person, or approve a person. */
export interface SignUpRights {
  readonly manage: boolean
  readonly approve: boolean
}

/** The text of the cap field as the contract has it: digits are a number, anything else is left for the schema to refuse. */
const capOf = (text: string): number | string => {
  const trimmed = text.trim()
  return /^\d+$/.test(trimmed) ? Number(trimmed) : trimmed
}

/** The sign-up (task 13.9): the three switches with what they count, and the waiting list with its approvals and removals. */
export function SignUpPanel({
  settings: read,
  waiting: readWaiting,
  groups: readGroups,
  rights,
  timeZone
}: {
  settings: SignUpSettings
  waiting: WaitingList
  groups: readonly WaitlistGroup[]
  rights: SignUpRights
  timeZone: string
}): JSX.Element {
  const [settings, setSettings] = useState(read)
  const [waiting, setWaiting] = useState(readWaiting)
  const [groups, setGroups] = useState(readGroups)
  const admitted = ({ waiting: changed, groups: kept, admitted: count }: AdmissionResult): void => {
    setWaiting(changed)
    setGroups(kept)
    setSettings((current) => ({
      ...current,
      waiting: changed.total,
      activeAccounts: current.activeAccounts + count
    }))
  }
  return (
    <div className="grid gap-6">
      <SwitchesCard
        settings={settings}
        canManage={rights.manage}
        onChanged={(changed) => {
          setSettings(changed)
        }}
      />
      <AdmitNextCard groups={groups} canAdmit={rights.approve} timeZone={timeZone} onAdmitted={admitted} />
      <WaitingCard
        waiting={waiting}
        rights={rights}
        timeZone={timeZone}
        onChanged={(changed, approved) => {
          setWaiting(changed)
          setSettings((current) => ({
            ...current,
            waiting: changed.total,
            activeAccounts: current.activeAccounts + (approved ? 1 : 0)
          }))
        }}
      />
    </div>
  )
}

/** The three switches: sign-up on or off, the waiting list on or off, and the cap on or off with its number. */
function SwitchesCard({
  settings,
  canManage,
  onChanged
}: {
  settings: SignUpSettings
  canManage: boolean
  onChanged: (settings: SignUpSettings) => void
}): JSX.Element {
  const t = useTranslations('AdminSignUp')
  const [api] = useState(() => createApiClient())
  const { switches } = settings
  const [open, setOpen] = useState(switches.open)
  const [waitingList, setWaitingList] = useState(switches.waitingList)
  const [capOn, setCapOn] = useState(switches.cap !== null)
  const [cap, setCap] = useState(switches.cap?.toString() ?? '')
  const [saved, setSaved] = useState(false)
  const form = useApiForm({
    schema: signUpSwitchesSchema,
    send: (body) => api.PUT('/admin/signup', { body }),
    onSuccess: (_body, changed) => {
      setSaved(true)
      onChanged(changed)
    }
  })
  return (
    <SettingsCard id="switches" title={t('switchesTitle')} lead={t('switchesLead')}>
      <p className="text-sm text-muted-foreground">
        {t('counts', { active: settings.activeAccounts, waiting: settings.waiting })}
      </p>
      {canManage ? (
        <form
          noValidate
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            setSaved(false)
            void form.run({ open, waitingList, cap: capOn ? capOf(cap) : null })
          }}
        >
          <CheckField label={t('open')} checked={open} onChange={setOpen} />
          <CheckField label={t('waitingList')} checked={waitingList} onChange={setWaitingList} />
          <CheckField label={t('capOn')} checked={capOn} onChange={setCapOn} />
          {capOn && (
            <TextField
              name="cap"
              inputMode="numeric"
              label={t('cap')}
              hint={t('capHint', { largest: LARGEST_USER_CAP })}
              value={cap}
              error={form.invalid.includes('cap') ? t('capError', { largest: LARGEST_USER_CAP }) : undefined}
              onChange={(event) => {
                setCap(event.target.value)
              }}
            />
          )}
          <SubmitButton pending={form.pending} label={t('save')} pendingLabel={t('saving')} />
          <FormFailure failure={form.failure} />
          {saved && form.failure === null && (
            <p role="status" className="text-sm text-muted-foreground">
              {t('saved')}
            </p>
          )}
        </form>
      ) : (
        <ul className="grid gap-1 text-sm">
          <li>{t(switches.open ? 'openIs' : 'closedIs')}</li>
          <li>{t(switches.waitingList ? 'waitingListIs' : 'noWaitingListIs')}</li>
          <li>{switches.cap === null ? t('noCapIs') : t('capIs', { cap: switches.cap })}</li>
        </ul>
      )}
    </SettingsCard>
  )
}

/** The people who wait, the longest-waiting first, each to approve past the cap or, at their request, to remove. */
function WaitingCard({
  waiting,
  rights,
  timeZone,
  onChanged
}: {
  waiting: WaitingList
  rights: SignUpRights
  timeZone: string
  onChanged: (waiting: WaitingList, approved?: boolean) => void
}): JSX.Element {
  const t = useTranslations('AdminSignUp')
  const zoned = useZonedTime(timeZone)
  const columns: [Column<WaitingPerson>, ...Column<WaitingPerson>[]] = [
    { key: 'email', heading: t('columns.email'), cell: (person) => person.email ?? person.id },
    { key: 'name', heading: t('columns.name'), cell: (person) => person.name ?? '—' },
    {
      key: 'since',
      heading: t('columns.since'),
      cell: (person) => zoned.day(person.waitingSince)
    },
    {
      key: 'actions',
      heading: t('columns.actions'),
      actions: true,
      cell: (person) => <PersonActions person={person} rights={rights} onChanged={onChanged} />
    }
  ]
  return (
    <SettingsCard title={t('waitingTitle')} lead={t('waitingLead')}>
      {waiting.people.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('nobody')}</p>
      ) : (
        <>
          <DataTable label={t('waitingTitle')} columns={columns} rows={waiting.people} rowKey={(person) => person.id} />
          {waiting.total > waiting.people.length && (
            <p className="text-sm text-muted-foreground">
              {t('firstOf', { shown: waiting.people.length, total: waiting.total })}
            </p>
          )}
        </>
      )}
      {rights.manage && <p className="text-sm text-muted-foreground">{t('removeNote')}</p>}
    </SettingsCard>
  )
}

/** The approval and the removal of one person of the waiting list. */
function PersonActions({
  person,
  rights,
  onChanged
}: {
  person: WaitingPerson
  rights: SignUpRights
  onChanged: (waiting: WaitingList, approved?: boolean) => void
}): JSX.Element {
  const t = useTranslations('AdminSignUp')
  const [api] = useState(() => createApiClient())
  const [confirming, setConfirming] = useState(false)
  const path = { params: { path: { userId: person.id } } }
  const name = person.email ?? person.id
  /** A refusal tells that the person was dealt with already, perhaps by another admin: the list is read again, and the refusal still shows. */
  const refresh = async (): Promise<boolean> => {
    const { data } = await api.GET('/admin/signup/waiting')
    if (data !== undefined) onChanged(data)
    return false
  }
  const approve = useApiForm({
    schema: z.object({}),
    send: () => api.PUT('/admin/signup/waiting/{userId}/approval', path),
    onSuccess: (_body, changed) => {
      onChanged(changed, true)
    },
    onRefused: refresh
  })
  const remove = useApiForm({
    schema: z.object({}),
    send: () => api.DELETE('/admin/signup/waiting/{userId}', path),
    onSuccess: (_body, changed) => {
      onChanged(changed)
    },
    onRefused: refresh
  })
  return (
    <div className="grid gap-2">
      {!confirming && (
        <div className="flex flex-wrap gap-2">
          {rights.approve && (
            <Button
              size="sm"
              disabled={approve.pending}
              aria-label={t('approveFor', { name })}
              onClick={() => {
                void approve.run({})
              }}
            >
              <PendingLabel pending={approve.pending} label={t('approve')} pendingLabel={t('working')} />
            </Button>
          )}
          {rights.manage && (
            <Button
              variant="outline"
              size="sm"
              aria-label={t('removeFor', { name })}
              onClick={() => {
                setConfirming(true)
              }}
            >
              {t('remove')}
            </Button>
          )}
        </div>
      )}
      {confirming && (
        <div className="grid gap-2">
          <p className="text-sm [overflow-wrap:anywhere]">{t('confirmRemove', { name })}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="destructive"
              className="h-auto min-h-9 max-w-full min-w-0 whitespace-normal [overflow-wrap:anywhere]"
              disabled={remove.pending}
              onClick={() => {
                void remove.run({})
              }}
            >
              <PendingLabel pending={remove.pending} label={t('removeNow', { name })} pendingLabel={t('working')} />
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                setConfirming(false)
              }}
            >
              {t('cancel')}
            </Button>
          </div>
        </div>
      )}
      <FormFailure failure={approve.failure ?? remove.failure} />
    </div>
  )
}
