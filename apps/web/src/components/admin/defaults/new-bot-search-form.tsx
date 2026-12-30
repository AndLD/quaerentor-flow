'use client'

import { type NewBotSearch, newBotSearchSchema } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useId, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { SubmitButton } from '@/components/account/submit-button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'

const SERVICES = ['googleNews', 'bingNews'] as const

/**
 * The search services that need no key, each on or off in a new bot (28.7): the admin's choice for the bots made from now on. One stays on, which the form says
 * before it sends and the server says again, since the server decides.
 */
export function NewBotSearchForm({ search }: { search: NewBotSearch }): JSX.Element {
  const t = useTranslations('AdminDefaults.search')
  const router = useRouter()
  const id = useId()
  const [api] = useState(() => createApiClient())
  const [draft, setDraft] = useState<NewBotSearch>(search)
  const [saved, setSaved] = useState(false)
  const form = useApiForm({
    schema: newBotSearchSchema,
    send: (body) => api.PUT('/admin/defaults/new-bot-search', { body }),
    onSuccess: () => {
      setSaved(true)
      router.refresh()
    }
  })
  return (
    <form
      noValidate
      aria-label={t('title')}
      className="grid gap-4 rounded-xl border bg-card p-4"
      onSubmit={(event) => {
        event.preventDefault()
        setSaved(false)
        void form.run(draft)
      }}
    >
      <h3 className="text-base font-semibold">{t('title')}</h3>
      <p className="text-muted-foreground">{t('lead')}</p>
      {SERVICES.map((service) => (
        <div key={service} className="grid grid-cols-[auto_1fr] items-center gap-x-2 gap-y-1">
          <Checkbox
            id={`${id}-${service}`}
            checked={draft[service]}
            aria-describedby={`${id}-${service}-hint`}
            onCheckedChange={(checked) => {
              setSaved(false)
              setDraft({ ...draft, [service]: checked === true })
            }}
          />
          <Label htmlFor={`${id}-${service}`}>{t(`${service}.name`)}</Label>
          <p id={`${id}-${service}-hint`} className="col-start-2 text-sm text-muted-foreground">
            {t(`${service}.hint`)}
          </p>
        </div>
      ))}
      {form.invalid.length > 0 && (
        <p role="alert" className="text-sm text-destructive">
          {t('lastOn')}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton pending={form.pending} label={t('save')} pendingLabel={t('working')} />
      </div>
      {saved && <p role="status">{t('saved')}</p>}
      <FormFailure failure={form.failure} />
    </form>
  )
}
