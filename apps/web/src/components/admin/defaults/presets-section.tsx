'use client'

import type { LimitPreset } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { Button } from '@/components/ui/button'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { Named, PresetForm, usePresetList } from '../limit-presets/preset-parts'

const NOTHING = z.object({})

/** One preset of the list: edit it, or delete it after a second press. Putting it on a user is done on that user's page. */
function PresetRow({
  preset,
  onEdit,
  onDeleted
}: {
  preset: LimitPreset
  onEdit: () => void
  onDeleted: () => void
}): JSX.Element {
  const t = useTranslations('AdminUsers')
  const [api] = useState(() => createApiClient())
  const [confirming, setConfirming] = useState(false)
  const remove = useApiForm({
    schema: NOTHING,
    send: () => api.DELETE('/admin/limit-presets/{presetId}', { params: { path: { presetId: preset.id } } }),
    onSuccess: onDeleted
  })
  return (
    <li className="grid gap-2 rounded-md border p-3">
      <h4 className="font-medium">{preset.name}</h4>
      <Named preset={preset} />
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" aria-label={t('presets.editOf', { name: preset.name })} onClick={onEdit}>
          {t('presets.edit')}
        </Button>
        <Button
          size="sm"
          variant={confirming ? 'destructive' : 'outline'}
          disabled={remove.pending}
          aria-label={t(confirming ? 'presets.confirmDeleteOf' : 'presets.deleteOf', { name: preset.name })}
          onClick={() => {
            if (confirming) void remove.run({})
            else setConfirming(true)
          }}
        >
          {t(confirming ? 'presets.confirmDelete' : 'presets.delete')}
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
      <FormFailure failure={remove.failure} />
    </li>
  )
}

/** The presets of limits on the page Defaults (I-241), made, changed and deleted by an admin with `users.limits`; the list is the one the server read. */
export function PresetsSection({ first }: { first: readonly LimitPreset[] }): JSX.Element {
  const t = useTranslations('AdminUsers')
  const router = useRouter()
  const { presets, reload } = usePresetList(first)
  // The page that the server read is what a return to it shows, so a change asks for it again, as the other forms of the page do
  const changed = (): void => {
    reload()
    router.refresh()
  }
  const [form, setForm] = useState<{ editing: LimitPreset | null } | null>(null)
  return (
    <section id="presets" aria-labelledby="defaults-presets" className="grid scroll-mt-4 gap-4">
      <h3 id="defaults-presets" className="text-base font-semibold">
        {t('presets.title')}
      </h3>
      <p className="text-muted-foreground">{t('presets.leadManage')}</p>
      {presets !== null && presets.length === 0 && form === null && (
        <p className="text-sm text-muted-foreground">{t('presets.none')}</p>
      )}
      {presets !== null && presets.length > 0 && (
        <ul className="grid gap-3" aria-label={t('presets.list')}>
          {presets.map((preset) => (
            <PresetRow
              key={preset.id}
              preset={preset}
              onEdit={() => {
                setForm({ editing: preset })
              }}
              onDeleted={changed}
            />
          ))}
        </ul>
      )}
      {form === null ? (
        <div>
          <Button
            variant="outline"
            onClick={() => {
              setForm({ editing: null })
            }}
          >
            {t('presets.new')}
          </Button>
        </div>
      ) : (
        <PresetForm
          key={form.editing?.id ?? 'new'}
          editing={form.editing}
          onSaved={() => {
            setForm(null)
            changed()
          }}
          onCancel={() => {
            setForm(null)
          }}
        />
      )}
    </section>
  )
}
