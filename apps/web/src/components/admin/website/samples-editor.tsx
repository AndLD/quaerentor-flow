'use client'

import { LANDING_SAMPLES, siteSamplesSchema, type LandingSample } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { SubmitButton } from '@/components/account/submit-button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { useSiteSave } from './use-site-save'

/**
 * The samples of the landing page that are written by hand (task 25.8): each can be hidden and shown again, and all of them can be hidden, so that
 * only the real bots that an admin marked stand there. With no real bot and every sample hidden the section is not on the page.
 */
export function SamplesEditor({ hidden: stored }: { hidden: readonly LandingSample[] }): JSX.Element {
  const t = useTranslations('AdminWebsite.samples')
  const names = useTranslations('Landing.examples')
  const [hidden, setHidden] = useState<readonly LandingSample[]>(stored)
  const { form, saved, edited } = useSiteSave(siteSamplesSchema, (api, body) =>
    api.PUT('/admin/site-content/samples', { body })
  )
  const shown = LANDING_SAMPLES.filter((sample) => !hidden.includes(sample))
  return (
    <form
      noValidate
      aria-label={t('title')}
      data-testid="samples"
      className="grid gap-4 rounded-xl border bg-card p-4"
      onSubmit={(event) => {
        event.preventDefault()
        void form.run({ hidden: LANDING_SAMPLES.filter((sample) => hidden.includes(sample)) })
      }}
    >
      <h2 className="text-lg font-semibold">{t('title')}</h2>
      <p className="text-muted-foreground">{t('lead')}</p>
      <ul className="grid gap-2">
        {LANDING_SAMPLES.map((sample) => (
          <li key={sample} className="flex items-center gap-2">
            <Checkbox
              id={`sample-${sample}`}
              checked={!hidden.includes(sample)}
              onCheckedChange={(checked) => {
                edited()
                setHidden(checked === true ? hidden.filter((other) => other !== sample) : [...hidden, sample])
              }}
            />
            <Label htmlFor={`sample-${sample}`}>{t('show', { sample: names(`${sample}.title`) })}</Label>
          </li>
        ))}
      </ul>
      {shown.length === 0 && <p className="text-sm text-muted-foreground">{t('allHidden')}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton pending={form.pending} label={t('save')} pendingLabel={t('working')} />
      </div>
      {saved && <p role="status">{t('saved')}</p>}
      <FormFailure failure={form.failure} />
    </form>
  )
}
