'use client'

import {
  type AdminSharedBot,
  type AdminUserDetail,
  limitOverrideSchema,
  UNLIMITED,
  userServiceKeysSchema,
  userTestModeSchema
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { SubmitButton } from '@/components/account/submit-button'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { bodyOf, fieldsOf, LimitFields } from '@/components/admin/limit-fields'
import { SharedBotsCard } from '@/components/admin/guests-cards'
import { LimitPresetsCard } from '@/components/admin/limit-presets-card'
import { PublishRightCard } from '@/components/admin/publish-right-card'
import { UserPlanCard } from '@/components/admin/user-plan-card'
import { UserLibraryReviewCard } from '@/components/admin/user-library-review-card'
import { UserSecurityCard } from '@/components/admin/user-security-card'
import { UserTagsCard } from '@/components/admin/user-tags-card'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { z } from 'zod'
import { PendingLabel } from '@/components/account/pending-label'
import { useZonedTime } from '@/lib/time/use-zoned-time'

/** What the admin who reads the page may change of the user: their permissions. */
export interface UserRights {
  readonly manage: boolean
  readonly limits: boolean
  readonly security: boolean
  /** May take a user's right to publish to the bots library, and give it back (task 25.7). */
  readonly library: boolean
  /** May end the access of a guest of a bot (task 22.5). */
  readonly botsManage: boolean
  /** May read the review of the bots library, and so which value of it holds for this user (task 25.10). */
  readonly libraryView: boolean
  /** May give the user a plan by hand (`plans.manage`, task 17.10). */
  readonly plans: boolean
}

/** A user's page: who they are, their bots and usage, the block, and the limits an admin raised for them. */
export function UserPanel({
  detail: read,
  sharedBots,
  rights,
  catalog = [],
  timeZone
}: {
  detail: AdminUserDetail
  /** The bots that other users shared with the user (task 22.5). */
  sharedBots: readonly AdminSharedBot[]
  rights: UserRights
  /** The plans of the catalog, read by an admin who may give one (task 17.10). */
  catalog?: readonly { readonly id: string; readonly name: string }[]
  timeZone: string
}): JSX.Element {
  const t = useTranslations('AdminUsers')
  const zoned = useZonedTime(timeZone)
  const [detail, setDetail] = useState(read)
  const [presetsApplied, setPresetsApplied] = useState(0)
  const { user, bots, limits, legalAcceptances } = detail
  const { usage } = limits
  return (
    <div className="grid gap-6">
      <SettingsCard selectable title={user.email ?? user.id} lead={user.name ?? undefined}>
        <p data-selectable className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <span>{t(`access.${user.access}`)}</span>
          <span>{t('plan', { plan: user.plan })}</span>
          <span>
            {t('registered', {
              date: zoned.day(user.createdAt)
            })}
          </span>
          {user.admin && <span>{t('admin')}</span>}
        </p>
      </SettingsCard>
      <UserTagsCard
        detail={detail}
        canManage={rights.manage}
        onChanged={(tags) => {
          setDetail((current) => ({ ...current, user: { ...current.user, tags } }))
        }}
      />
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
      <SettingsCard title={t('legalTitle')} lead={t('legalLead')}>
        {legalAcceptances.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('legalNone')}</p>
        ) : (
          <ul className="grid gap-2">
            {legalAcceptances.map(({ document, version, acceptedAt }) => (
              <li
                key={`${document}-${version}-${acceptedAt}`}
                className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1"
              >
                <span className="break-words">
                  {t(`legalDocument.${document}`)}, {t('legalVersion', { version })}
                </span>
                <time dateTime={acceptedAt} className="text-sm text-muted-foreground">
                  {zoned.time(acceptedAt)}
                </time>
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
          <li>{t('sentenceUsed', { limit: usage.limits.sentenceLength })}</li>
          <li>{t('guestsUsed', { limit: usage.limits.guestsPerBot })}</li>
        </ul>
      </SettingsCard>
      <SharedBotsCard userId={user.id} bots={sharedBots} canManage={rights.botsManage} />
      <AccessCard detail={detail} canManage={rights.manage} onChanged={setDetail} />
      {rights.plans && (
        <UserPlanCard
          userId={user.id}
          plan={user.plan}
          plans={catalog}
          timeZone={timeZone}
          onChanged={(plan) => {
            setDetail((current) => ({ ...current, user: { ...current.user, plan } }))
          }}
        />
      )}
      {rights.security && <UserSecurityCard user={user} />}
      <PublishRightCard
        detail={detail}
        canManage={rights.library}
        onChanged={(publishRight) => {
          setDetail((current) => ({ ...current, publishRight }))
        }}
      />
      {rights.libraryView && <UserLibraryReviewCard userId={user.id} />}
      <TestModeCard detail={detail} canChange={rights.limits} onChanged={setDetail} />
      <ServiceKeysCard detail={detail} canChange={rights.limits} onChanged={setDetail} />
      {rights.limits && (
        <LimitsCard
          // What a preset sets shows in the fields: they start again from the limits that were raised
          key={presetsApplied}
          detail={detail}
          onChanged={(changed) => {
            setDetail((current) => ({ ...current, limits: changed }))
          }}
        />
      )}
      {rights.limits && (
        <LimitPresetsCard
          detail={detail}
          onApplied={(changed) => {
            setPresetsApplied((count) => count + 1)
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
 * Whether the user's bots work on the service's keys and not on their own (task 13.21), with the hint of the countries: a hint to the admin
 * and no bar, so the switch works whatever it says.
 */
function ServiceKeysCard({
  detail,
  canChange,
  onChanged
}: {
  detail: AdminUserDetail
  canChange: boolean
  onChanged: (detail: AdminUserDetail) => void
}): JSX.Element {
  const t = useTranslations('AdminUsers.serviceKeys')
  const [api] = useState(() => createApiClient())
  const { on, regionHint } = detail.serviceKeys
  const change = useApiForm({
    schema: userServiceKeysSchema,
    send: (body) =>
      api.PUT('/admin/users/{userId}/service-keys', { params: { path: { userId: detail.user.id } }, body }),
    onSuccess: (_body, changed) => {
      onChanged(changed)
    }
  })
  return (
    <SettingsCard title={t('title')} lead={t('lead')}>
      <p className="text-sm">{t(on ? 'on' : 'off')}</p>
      {regionHint && (
        <p role="note" className="rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm">
          {t('regionHint')}
        </p>
      )}
      {canChange && (
        <Button
          variant="outline"
          className="h-auto w-fit max-w-full whitespace-normal py-2 text-left"
          disabled={change.pending}
          onClick={() => void change.run({ on: !on })}
        >
          <PendingLabel pending={change.pending} label={t(on ? 'switchOff' : 'switchOn')} pendingLabel={t('working')} />
        </Button>
      )}
      <FormFailure failure={change.failure} />
    </SettingsCard>
  )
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
  const [fields, setFields] = useState(() => fieldsOf(override))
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
          void form.run(bodyOf(fields))
        }}
      >
        <LimitFields value={fields} onChange={setFields} invalid={form.invalid} now={usage.limits} idPrefix="" />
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
