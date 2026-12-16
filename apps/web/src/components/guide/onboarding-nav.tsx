'use client'

import { updateAccountSchema } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { Button } from '@/components/ui/button'
import { Link, useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { AREA_PATH } from '@/lib/session/areas'

interface OnboardingNavProps {
  /** The step before; none on the first one. */
  back?: string
  /** The step after; none while this one is not done, and on the last one. */
  next?: string
  /** Where the last step leads once the onboarding is over; none on the other steps, which offer to skip it. */
  finishTo?: string
}

/** The way through the onboarding: back, on, and out of it, which the service keeps so that no device starts it again. */
export function OnboardingNav({ back, next, finishTo }: OnboardingNavProps): JSX.Element {
  const t = useTranslations('Guide.nav')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const leave = useApiForm({
    schema: updateAccountSchema,
    send: (body) => api.PATCH('/account', { body }),
    onSuccess: () => {
      router.push(finishTo ?? AREA_PATH.Cabinet)
      // The layout holds what the account was: read again, it shows the tour
      router.refresh()
    }
  })
  const end = (): void => {
    void leave.run({ onboardingDone: true })
  }

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {back !== undefined && (
          <Button asChild variant="outline">
            <Link href={back}>{t('back')}</Link>
          </Button>
        )}
        {next !== undefined && (
          <Button asChild>
            <Link href={next}>{t('next')}</Link>
          </Button>
        )}
        {finishTo === undefined ? (
          <Button variant="ghost" className="ml-auto h-auto whitespace-normal" disabled={leave.pending} onClick={end}>
            {t('skip')}
          </Button>
        ) : (
          <Button className="h-auto min-h-9 whitespace-normal" disabled={leave.pending} onClick={end}>
            {t('finish')}
          </Button>
        )}
      </div>
      <FormFailure failure={leave.failure} />
    </div>
  )
}
