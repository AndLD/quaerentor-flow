'use client'

import {
  type AdminUserDetail,
  type Limit,
  type LimitPreset,
  saveLimitPresetSchema,
  UNLIMITED
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useEffect, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { SubmitButton } from '@/components/account/submit-button'
import { TextField } from '@/components/account/text-field'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { bodyOf, fieldsOf, LIMIT_NAMES, LimitFields, type LimitFieldsValue } from './limit-fields'

const NOTHING = z.object({})

const NO_FIELDS = fieldsOf({})

/** What a preset names, each limit by its words. */
function Named({ preset }: { preset: LimitPreset }): JSX.Element {
  const t = useTranslations('AdminUsers')
  const named = LIMIT_NAMES.flatMap((name) => {
    const limit = preset.limits[name]
    return limit === null ? [] : [{ name, limit }]
  })
  return (
    <ul className="grid gap-0.5 text-sm text-muted-foreground">
      {named.map(({ name, limit }) => (
        <li key={name}>
          {t('presets.names', { limit: t(`limit.${name}`), value: limit === UNLIMITED ? t('unlimited') : limit })}
        </li>
      ))}
    </ul>
  )
}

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

/** One preset of the list: apply it to the user after the change is shown, edit it, or delete it after a second press. */
function PresetRow({
  preset,
  detail,
  onApplied,
  onEdit,
  onDeleted
}: {
  preset: LimitPreset
  detail: AdminUserDetail
  onApplied: (limits: AdminUserDetail['limits']) => void
  onEdit: () => void
  onDeleted: () => void
}): JSX.Element {
  const t = useTranslations('AdminUsers')
  const [api] = useState(() => createApiClient())
  const [confirming, setConfirming] = useState<'apply' | 'delete' | null>(null)
  const [applied, setApplied] = useState(false)
  const apply = useApiForm({
    schema: NOTHING,
    send: () =>
      api.POST('/admin/users/{userId}/limits/apply-preset', {
        params: { path: { userId: detail.user.id } },
        body: { presetId: preset.id }
      }),
    onSuccess: (_body, limits) => {
      setConfirming(null)
      setApplied(true)
      onApplied(limits)
    }
  })
  const remove = useApiForm({
    schema: NOTHING,
    send: () => api.DELETE('/admin/limit-presets/{presetId}', { params: { path: { presetId: preset.id } } }),
    onSuccess: onDeleted
  })
  return (
    <li className="grid gap-2 rounded-md border p-3">
      <h3 className="font-medium">{preset.name}</h3>
      <Named preset={preset} />
      {confirming === 'apply' && <Change preset={preset} now={detail.limits.usage.limits} />}
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant={confirming === 'apply' ? 'default' : 'outline'}
          disabled={apply.pending}
          aria-label={t(confirming === 'apply' ? 'presets.confirmApplyOf' : 'presets.applyOf', { name: preset.name })}
          onClick={() => {
            setApplied(false)
            if (confirming === 'apply') void apply.run({})
            else setConfirming('apply')
          }}
        >
          {t(confirming === 'apply' ? 'presets.confirmApply' : 'presets.apply')}
        </Button>
        <Button size="sm" variant="outline" aria-label={t('presets.editOf', { name: preset.name })} onClick={onEdit}>
          {t('presets.edit')}
        </Button>
        <Button
          size="sm"
          variant={confirming === 'delete' ? 'destructive' : 'outline'}
          disabled={remove.pending}
          aria-label={t(confirming === 'delete' ? 'presets.confirmDeleteOf' : 'presets.deleteOf', {
            name: preset.name
          })}
          onClick={() => {
            if (confirming === 'delete') void remove.run({})
            else setConfirming('delete')
          }}
        >
          {t(confirming === 'delete' ? 'presets.confirmDelete' : 'presets.delete')}
        </Button>
        {confirming !== null && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setConfirming(null)
            }}
          >
            {t('cancel')}
          </Button>
        )}
      </div>
      <FormFailure failure={apply.failure ?? remove.failure} />
      {applied && (
        <p role="status" className="text-sm text-muted-foreground">
          {t('presets.applied', { name: preset.name })}
        </p>
      )}
    </li>
  )
}

/** The form of a preset: a name and the limits it names, a field left empty naming none. */
function PresetForm({
  editing,
  onSaved,
  onCancel
}: {
  editing: LimitPreset | null
  onSaved: () => void
  onCancel: () => void
}): JSX.Element {
  const t = useTranslations('AdminUsers')
  const [api] = useState(() => createApiClient())
  const [name, setName] = useState(editing?.name ?? '')
  const [fields, setFields] = useState<LimitFieldsValue>(() =>
    editing === null ? NO_FIELDS : fieldsOf(editing.limits)
  )
  const form = useApiForm({
    schema: saveLimitPresetSchema,
    send: (body) =>
      editing === null
        ? api.POST('/admin/limit-presets', { body })
        : api.PUT('/admin/limit-presets/{presetId}', { params: { path: { presetId: editing.id } }, body }),
    onSuccess: onSaved
  })
  return (
    <form
      noValidate
      className="grid gap-4 rounded-md border p-3"
      aria-label={t(editing === null ? 'presets.newForm' : 'presets.editForm')}
      onSubmit={(event) => {
        event.preventDefault()
        void form.run({ name, limits: bodyOf(fields) })
      }}
    >
      <TextField
        name="presetName"
        label={t('presets.name')}
        value={name}
        error={form.invalid.includes('name') ? t('presets.nameError') : undefined}
        onChange={(event) => {
          setName(event.target.value)
        }}
      />
      <LimitFields value={fields} onChange={setFields} invalid={form.invalid} idPrefix="preset-" />
      {form.invalid.includes('limits') && <p className="text-sm text-destructive">{t('presets.limitsError')}</p>}
      <div className="flex flex-wrap gap-2">
        <SubmitButton
          pending={form.pending}
          label={t(editing === null ? 'presets.make' : 'presets.save')}
          pendingLabel={t('saving')}
        />
        <Button type="button" variant="ghost" onClick={onCancel}>
          {t('cancel')}
        </Button>
      </div>
      <FormFailure failure={form.failure} />
    </form>
  )
}

/** The presets of limits (task 13.19): kept by the admins, and applied to this user after the page says what will change. */
export function LimitPresetsCard({
  detail,
  onApplied
}: {
  detail: AdminUserDetail
  onApplied: (limits: AdminUserDetail['limits']) => void
}): JSX.Element {
  const t = useTranslations('AdminUsers')
  const [api] = useState(() => createApiClient())
  const [presets, setPresets] = useState<LimitPreset[] | null>(null)
  const [form, setForm] = useState<{ editing: LimitPreset | null } | null>(null)
  // Counts the reads that the page asked for: a save or a deletion asks the list again
  const [reads, setReads] = useState(0)
  const load = (): void => {
    setReads((count) => count + 1)
  }
  useEffect(() => {
    let current = true
    api.GET('/admin/limit-presets').then(
      ({ data }) => {
        if (current && data !== undefined) setPresets(data.presets)
      },
      () => {
        if (current) setPresets((held) => held ?? [])
      }
    )
    return () => {
      current = false
    }
  }, [api, reads])
  return (
    <SettingsCard title={t('presets.title')} lead={t('presets.lead')}>
      {presets !== null && presets.length === 0 && form === null && (
        <p className="text-sm text-muted-foreground">{t('presets.none')}</p>
      )}
      {presets !== null && presets.length > 0 && (
        <ul className="grid gap-3" aria-label={t('presets.list')}>
          {presets.map((preset) => (
            <PresetRow
              key={preset.id}
              preset={preset}
              detail={detail}
              onApplied={onApplied}
              onEdit={() => {
                setForm({ editing: preset })
              }}
              onDeleted={load}
            />
          ))}
        </ul>
      )}
      {form === null ? (
        <Button
          variant="outline"
          onClick={() => {
            setForm({ editing: null })
          }}
        >
          {t('presets.new')}
        </Button>
      ) : (
        <PresetForm
          key={form.editing?.id ?? 'new'}
          editing={form.editing}
          onSaved={() => {
            setForm(null)
            load()
          }}
          onCancel={() => {
            setForm(null)
          }}
        />
      )}
    </SettingsCard>
  )
}
