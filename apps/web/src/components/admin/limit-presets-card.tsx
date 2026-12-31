'use client'

import { type AdminUserDetail, type Limit, type LimitPreset, UNLIMITED } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { Link } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { LIMIT_NAMES } from './limit-fields'
import { Named, usePresetList } from './limit-presets/preset-parts'

const NOTHING = z.object({})

/** What applying a preset to the user will change: each limit it names, as it holds now and as the preset gives it. */
function Change({ preset, now }: { preset: LimitPreset; now: Readonly<Record<string, Limit>> }): JSX.Element {
  const t = useTranslations('AdminUsers')
  const word = (limit: Limit): string | number => (limit === UNLIMITED ? t('unlimited') : limit)
  return (
    <div className="grid gap-1 text-sm">
      <p>{t('presets.willChange', { name: preset.name })}</p>
      <ul className="grid gap-0.5">
        {LIMIT_NAMES.flatMap((name) => {
          const limit = preset.limits[name]
          return limit === null
            ? []
            : [
                <li key={name}>
                  {t('presets.change', { limit: t(`limit.${name}`), now: word(now[name] ?? 0), next: word(limit) })}
                </li>
              ]
        })}
      </ul>
      <p className="text-muted-foreground">{t('presets.noLower')}</p>
    </div>
  )
}

/** One preset of the list: apply it to the user after the change is shown. Making, changing and deleting presets is on the page Defaults (I-241). */
function PresetRow({
  preset,
  detail,
  onApplied
}: {
  preset: LimitPreset
  detail: AdminUserDetail
  onApplied: (limits: AdminUserDetail['limits']) => void
}): JSX.Element {
  const t = useTranslations('AdminUsers')
  const [api] = useState(() => createApiClient())
  const [confirming, setConfirming] = useState(false)
  const [applied, setApplied] = useState(false)
  const apply = useApiForm({
    schema: NOTHING,
    send: () =>
      api.POST('/admin/users/{userId}/limits/apply-preset', {
        params: { path: { userId: detail.user.id } },
        body: { presetId: preset.id }
      }),
    onSuccess: (_body, limits) => {
      setConfirming(false)
      setApplied(true)
      onApplied(limits)
    }
  })
  return (
    <li className="grid gap-2 rounded-md border p-3">
      <h3 className="font-medium">{preset.name}</h3>
      <Named preset={preset} />
      {confirming && <Change preset={preset} now={detail.limits.usage.limits} />}
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant={confirming ? 'default' : 'outline'}
          disabled={apply.pending}
          aria-label={t(confirming ? 'presets.confirmApplyOf' : 'presets.applyOf', { name: preset.name })}
          onClick={() => {
            setApplied(false)
            if (confirming) void apply.run({})
            else setConfirming(true)
          }}
        >
          {t(confirming ? 'presets.confirmApply' : 'presets.apply')}
        </Button>
        {confirming && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setConfirming(false)
            }}
          >
            {t('cancel')}
          </Button>
        )}
      </div>
      <FormFailure failure={apply.failure} />
      {applied && (
        <p role="status" className="text-sm text-muted-foreground">
          {t('presets.applied', { name: preset.name })}
        </p>
      )}
    </li>
  )
}

/**
 * The presets of limits on a user's page (task 13.19): applied to this user after the page says what will change. The presets are made, changed and
 * deleted on the page Defaults, which the link leads to; an admin who holds `users.limits` opens it (I-241).
 */
export function LimitPresetsCard({
  detail,
  onApplied
}: {
  detail: AdminUserDetail
  onApplied: (limits: AdminUserDetail['limits']) => void
}): JSX.Element {
  const t = useTranslations('AdminUsers')
  const { presets } = usePresetList(null)
  return (
    <SettingsCard title={t('presets.title')} lead={t('presets.lead')}>
      {presets !== null && presets.length === 0 && <p className="text-sm text-muted-foreground">{t('presets.none')}</p>}
      {presets !== null && presets.length > 0 && (
        <ul className="grid gap-3" aria-label={t('presets.list')}>
          {presets.map((preset) => (
            <PresetRow key={preset.id} preset={preset} detail={detail} onApplied={onApplied} />
          ))}
        </ul>
      )}
      <p className="text-sm">
        {t('presets.managedOn')}{' '}
        <Link href="/admin/defaults#presets" className="font-medium underline underline-offset-4">
          {t('presets.managedLink')}
        </Link>
      </p>
    </SettingsCard>
  )
}
