'use client'

import { updateAccountSchema } from '@quaerentor/contracts'
import { useLocale, useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { FormStatus } from '@/components/account/form-status'
import { SelectField } from '@/components/account/select-field'
import { SubmitButton } from '@/components/account/submit-button'
import { LOCALE_NAMES, LOCALES } from '@/i18n/locales'
import { usePathname, useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { valuesOf } from '@/lib/forms/field-values'
import { useApiForm } from '@/lib/forms/use-api-form'
import { timeZoneName } from '@/lib/settings/time-zones'
import { SettingsCard } from './settings-card'

/** The language of the website and the emails, and the time zone: both are the defaults of a new bot too. */
export function PreferencesCard({
  language,
  timeZone,
  timeZones
}: {
  language: string
  timeZone: string
  timeZones: readonly string[]
}): JSX.Element {
  const t = useTranslations('Settings')
  const locale = useLocale()
  const pathname = usePathname()
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const [saved, setSaved] = useState(false)

  const form = useApiForm({
    schema: updateAccountSchema,
    send: (body) => api.PATCH('/account', { body }),
    onSuccess: ({ language: chosen }) => {
      setSaved(true)
      // A new language is this page in it; the pages follow the account's language from here on
      if (chosen !== undefined && chosen !== locale) router.replace(pathname, { locale: chosen })
      else router.refresh()
    }
  })

  return (
    <SettingsCard id="preferences" title={t('preferences.title')} lead={t('preferences.lead')}>
      <form
        noValidate
        onSubmit={(event) => {
          setSaved(false)
          form.submit(valuesOf)(event)
        }}
        className="grid gap-4"
      >
        <SelectField name="language" label={t('preferences.language')} defaultValue={language}>
          {LOCALES.map((known) => (
            <option key={known} value={known} lang={known}>
              {LOCALE_NAMES[known]}
            </option>
          ))}
        </SelectField>
        <SelectField name="timeZone" label={t('preferences.timeZone')} defaultValue={timeZoneName(timeZone)}>
          {timeZones.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </SelectField>
        <SubmitButton pending={form.pending} label={t('save')} pendingLabel={t('saving')} />
        <FormStatus text={saved ? t('saved') : null} />
        <FormFailure failure={form.failure} />
      </form>
    </SettingsCard>
  )
}
