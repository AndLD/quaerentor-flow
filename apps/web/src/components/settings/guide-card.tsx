'use client'

import { updateAccountSchema } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { Link, useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { AREA_PATH, WELCOME_PATH } from '@/lib/session/areas'

/** The way to start the onboarding and the tour of the cabinet again (task 12.10). */
export function GuideCard(): JSX.Element {
  const t = useTranslations('Settings.guide')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const tour = useApiForm({
    schema: updateAccountSchema,
    send: (body) => api.PATCH('/account', { body }),
    onSuccess: () => {
      router.push(AREA_PATH.Cabinet)
      router.refresh()
    }
  })

  return (
    <SettingsCard title={t('title')} lead={t('lead')}>
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline" className="h-auto min-h-9 whitespace-normal">
          <Link href={WELCOME_PATH}>{t('onboarding')}</Link>
        </Button>
        <Button
          variant="outline"
          className="h-auto min-h-9 whitespace-normal"
          disabled={tour.pending}
          // A user who has left the onboarding midway asks for the tour, not for the onboarding
          onClick={() => void tour.run({ tourDone: false, onboardingDone: true })}
        >
          {t('tour')}
        </Button>
      </div>
      <FormFailure failure={tour.failure} />
    </SettingsCard>
  )
}
