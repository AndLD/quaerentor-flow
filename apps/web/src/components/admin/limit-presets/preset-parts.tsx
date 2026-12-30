'use client'

import { type LimitPreset, saveLimitPresetSchema, UNLIMITED } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useEffect, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { SubmitButton } from '@/components/account/submit-button'
import { TextField } from '@/components/account/text-field'
import { Button } from '@/components/ui/button'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { bodyOf, fieldsOf, LIMIT_NAMES, LimitFields, type LimitFieldsValue } from '../limit-fields'

const NO_FIELDS = fieldsOf({})

/** What a preset names, each limit by its words. */
export function Named({ preset }: { preset: LimitPreset }): JSX.Element {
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

/**
 * The presets of limits as a page keeps them: the list the server read, if it did, else the one the page asks for, and again after each change
 * that `reload` is told of. A list that cannot be read is empty, and a list that was read stays where a later read fails.
 */
export function usePresetList(first: readonly LimitPreset[] | null): {
  presets: readonly LimitPreset[] | null
  reload: () => void
} {
  const [api] = useState(() => createApiClient())
  const [presets, setPresets] = useState<readonly LimitPreset[] | null>(first)
  // Counts the reads that the page asked for: a save or a deletion asks the list again
  const [reads, setReads] = useState(first === null ? 1 : 0)
  useEffect(() => {
    if (reads === 0) return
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
  return {
    presets,
    reload: () => {
      setReads((count) => count + 1)
    }
  }
}

/** The form of a preset: a name and the limits it names, a field left empty naming none. */
export function PresetForm({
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
