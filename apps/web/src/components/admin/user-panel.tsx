'use client'

import { type AdminUserDetail, limitOverrideSchema, UNLIMITED, userTestModeSchema } from '@quaerentor/contracts'
import { useFormatter, useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { SubmitButton } from '@/components/account/submit-button'
import { TextField } from '@/components/account/text-field'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { z } from 'zod'
import { PendingLabel } from '@/components/account/pending-label'

/** What the admin who reads the page may change of the user: their permissions. */
export interface UserRights {
  readonly manage: boolean
  readonly limits: boolean
}

const LIMIT_NAMES = [
  'bots',
  'topicsPerBot',
  'runsPer24Hours',
  'fixedItemsPerBot',
  'retentionDays',
  'dataRequestTestsPerDay'
] as const

/** A user's page: who they are, their bots and usage, the block, and the limits an admin raised for them. */
export function UserPanel({ detail: read, rights }: { detail: AdminUserDetail; rights: UserRights }): JSX.Element {
  const t = useTranslations('AdminUsers')
  const format = useFormatter()
  const [detail, setDetail] = useState(read)
  const { user, bots, limits } = detail
  const { usage } = limits
  return (
    <div className="grid gap-6">
      <SettingsCard selectable title={user.email ?? user.id} lead={user.name ?? undefined}>
        <p data-selectable className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <span>{t(`access.${user.access}`)}</span>
          <span>{t('plan', { plan: user.plan })}</span>
          <span>
            {t('registered', {
              date: format.dateTime(new Date(user.createdAt), { dateStyle: 'medium', timeZone: 'UTC' })
            })}
          </span>
          {user.admin && <span>{t('admin')}</span>}
        </p>
      </SettingsCard>
      <SettingsCard title={t('bots')}>
        {bots.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('noBots')}</p>
        ) : (
          <ul className="grid gap-2">
            {bots.map((bot) => (
              <li key={bot.id} className="flex flex-wrap items-baseline justify-between gap-2">
                <span data-selectable className="break-words">
                  {bot.name}
                </span>
                <span className="text-sm text-muted-foreground">
                  {t(`botState.${bot.state}`)}
                  {bot.pauseReason !== undefined && `, ${t(`pausedBy.${bot.pauseReason}`)}`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </SettingsCard>
      <SettingsCard title={t('usage')}>
        <ul className="grid gap-1 text-sm">
          <li>
            {usage.limits.bots === UNLIMITED
              ? t('botsUsedUnlimited', { used: usage.botsUsed })
              : t('botsUsed', { used: usage.botsUsed, limit: usage.limits.bots })}
          </li>
          <li>
            {usage.limits.runsPer24Hours === UNLIMITED
              ? t('runsUsedUnlimited', { used: usage.runsUsed })
              : t('runsUsed', { used: usage.runsUsed, limit: usage.limits.runsPer24Hours })}
          </li>
        </ul>
      </SettingsCard>
      <AccessCard detail={detail} canManage={rights.manage} onChanged={setDetail} />
      <TestModeCard detail={detail} canChange={rights.limits} onChanged={setDetail} />
      {rights.limits && (
        <LimitsCard
          detail={detail}
          onChanged={(changed) => {
            setDetail((current) => ({ ...current, limits: changed }))
          }}
        />
      )}
    </div>
  )
}

/** The block and the unblock of a user: a block asks to be confirmed, and an admin or a waiting user is told why there is none. */
function AccessCard({
  detail,
  canManage,
  onChanged
}: {
  detail: AdminUserDetail
  canManage: boolean
  onChanged: (detail: AdminUserDetail) => void
}): JSX.Element {
  const t = useTranslations('AdminUsers')
  const [api] = useState(() => createApiClient())
  const [confirming, setConfirming] = useState(false)
  const { user } = detail
  const name = user.email ?? user.id
  const path = { params: { path: { userId: user.id } } }
  const block = useApiForm({
    schema: z.object({}),
    send: () => api.PUT('/admin/users/{userId}/block', path),
    onSuccess: (_body, changed) => {
      setConfirming(false)
      onChanged(changed)
    }
  })
  const unblock = useApiForm({
    schema: z.object({}),
    send: () => api.DELETE('/admin/users/{userId}/block', path),
    onSuccess: (_body, changed) => {
      onChanged(changed)
    }
  })
  return (
    <SettingsCard title={t('blockTitle')} lead={t('blockLead')}>
      {user.access === 'blocked' && (
        <p role="note" className="text-sm font-medium text-destructive">
          {t('blockedNote')}
        </p>
      )}
      {user.admin && user.access !== 'blocked' && (
        <p role="note" className="text-sm">
          {t('adminNote')}
        </p>
      )}
      {user.access === 'waiting' && (
        <p role="note" className="text-sm">
          {t('waitingNote')}
        </p>
      )}
      {canManage && user.access === 'blocked' && (
        <>
          <Button
            variant="outline"
            disabled={unblock.pending}
            onClick={() => {
              void unblock.run({})
            }}
          >
            <PendingLabel pending={unblock.pending} label={t('unblock')} pendingLabel={t('working')} />
          </Button>
          <FormFailure failure={unblock.failure} />
        </>
      )}
      {canManage && user.access === 'active' && !user.admin && !confirming && (
        <Button
          variant="outline"
          onClick={() => {
            setConfirming(true)
          }}
        >
          {t('block')}
        </Button>
      )}
      {canManage && confirming && (
        <div className="grid gap-2">
          <p className="text-sm">{t('confirmBlock', { name })}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="destructive"
              className="h-auto min-h-9 max-w-full min-w-0 whitespace-normal [overflow-wrap:anywhere]"
              disabled={block.pending}
              onClick={() => {
                void block.run({})
              }}
            >
              <PendingLabel pending={block.pending} label={t('blockNow', { name })} pendingLabel={t('working')} />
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
          <FormFailure failure={block.failure} />
        </div>
      )}
    </SettingsCard>
  )
}

/** Whether the test mode is closed for the user, and the closing or opening of it. */
function TestModeCard({
  detail,
  canChange,
  onChanged
}: {
  detail: AdminUserDetail
  canChange: boolean
  onChanged: (detail: AdminUserDetail) => void
}): JSX.Element {
  const t = useTranslations('AdminUsers.testMode')
  const [api] = useState(() => createApiClient())
  const { closed } = detail.testMode
  const change = useApiForm({
    schema: userTestModeSchema,
    send: (body) => api.PUT('/admin/users/{userId}/test-mode', { params: { path: { userId: detail.user.id } }, body }),
    onSuccess: (_body, changed) => {
      onChanged(changed)
    }
  })
  return (
    <SettingsCard title={t('title')} lead={t('lead')}>
      <p className="text-sm">{t(closed ? 'closed' : 'open')}</p>
      {canChange && (
        <Button
          variant="outline"
          className="w-fit"
          disabled={change.pending}
          onClick={() => void change.run({ closed: !closed })}
        >
          <PendingLabel pending={change.pending} label={t(closed ? 'reopen' : 'close')} pendingLabel={t('working')} />
        </Button>
      )}
      <FormFailure failure={change.failure} />
    </SettingsCard>
  )
}

/**
 * The text of a field of the limits form as the contract has it: unlimited where its box is ticked, empty is none, digits are a number,
 * anything else is left for the schema to refuse.
 */
const raised = (text: string, unlimited: boolean): number | null | string => {
  if (unlimited) return UNLIMITED
  const trimmed = text.trim()
  if (trimmed === '') return null
  return /^\d+$/.test(trimmed) ? Number(trimmed) : trimmed
}

/** What an admin raised for the user, one field to a limit, with the limit that holds now beside it. */
function LimitsCard({
  detail,
  onChanged
}: {
  detail: AdminUserDetail
  onChanged: (limits: AdminUserDetail['limits']) => void
}): JSX.Element {
  const t = useTranslations('AdminUsers')
  const [api] = useState(() => createApiClient())
  const { override, usage } = detail.limits
  const [fields, setFields] = useState(() =>
    Object.fromEntries(
      LIMIT_NAMES.map((name) => [name, override[name] === UNLIMITED ? '' : (override[name]?.toString() ?? '')])
    )
  )
  const [unlimited, setUnlimited] = useState(() =>
    Object.fromEntries(LIMIT_NAMES.map((name) => [name, override[name] === UNLIMITED]))
  )
  const [saved, setSaved] = useState(false)
  const form = useApiForm({
    schema: limitOverrideSchema,
    send: (body) => api.PUT('/admin/users/{userId}/limits', { params: { path: { userId: detail.user.id } }, body }),
    onSuccess: (_body, changed) => {
      setSaved(true)
      onChanged(changed)
    }
  })
  return (
    <SettingsCard title={t('limitsTitle')} lead={t('limitsLead')}>
      <form
        noValidate
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault()
          setSaved(false)
          void form.run(
            Object.fromEntries(LIMIT_NAMES.map((name) => [name, raised(fields[name] ?? '', unlimited[name] === true)]))
          )
        }}
      >
        {LIMIT_NAMES.map((name) => (
          <div key={name} className="grid gap-2">
            <TextField
              name={name}
              inputMode="numeric"
              label={t(`limit.${name}`)}
              hint={
                usage.limits[name] === UNLIMITED
                  ? t('limitHintUnlimited')
                  : t('limitHint', { value: usage.limits[name] })
              }
              value={fields[name] ?? ''}
              disabled={unlimited[name] === true}
              error={form.invalid.includes(name) ? t('limitError') : undefined}
              onChange={(event) => {
                setFields((current) => ({ ...current, [name]: event.target.value }))
              }}
            />
            <div className="flex items-center gap-2">
              <Checkbox
                id={`unlimited-${name}`}
                checked={unlimited[name] === true}
                aria-label={t('unlimitedOf', { limit: t(`limit.${name}`) })}
                onCheckedChange={(checked) => {
                  setUnlimited((current) => ({ ...current, [name]: checked === true }))
                }}
              />
              <Label htmlFor={`unlimited-${name}`}>{t('unlimited')}</Label>
            </div>
          </div>
        ))}
        <SubmitButton pending={form.pending} label={t('saveLimits')} pendingLabel={t('saving')} />
        <FormFailure failure={form.failure} />
        {saved && form.failure === null && (
          <p role="status" className="text-sm text-muted-foreground">
            {t('limitsSaved')}
          </p>
        )}
      </form>
    </SettingsCard>
  )
}
