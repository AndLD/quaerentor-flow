'use client'

import { type MyTrial, TRIAL_STATE } from '@quaerentor/contracts'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { Button } from '@/components/ui/button'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { useZonedTime } from '@/lib/time/use-zoned-time'

const NOTHING = z.object({})

/**
 * The trial of Pro on the plans page (task 17.4), for a person who is signed in: it says that the trial comes with the opening of buying while buying is
 * closed for them, starts it by a press once it is open, says until when a running one lasts, and that it was had. A person who holds Pro already is told
 * nothing. A visitor has the one line that says what the trial is.
 */
export function TrialCard({ trial, timeZone }: { trial: MyTrial | null; timeZone: string }): JSX.Element | null {
  const t = useTranslations('Plans.trial')
  const days = useTranslations('Plans')
  const { time } = useZonedTime(timeZone)
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const form = useApiForm({
    schema: NOTHING,
    send: () => api.POST('/billing/trial'),
    onSuccess: () => {
      router.refresh()
    }
  })
  if (trial === null)
    return (
      <p data-testid="trial-visitor" className="text-sm text-muted-foreground">
        {t('visitor')}
      </p>
    )
  const length = days('days', { count: trial.days })
  switch (trial.state) {
    case TRIAL_STATE.Closed:
      return (
        <p data-testid="trial-closed" className="text-sm text-muted-foreground">
          {t('closed', { length })}
        </p>
      )
    case TRIAL_STATE.Available:
      return (
        <section data-testid="trial-available" className="grid gap-3 rounded-lg border p-4">
          <h2 className="text-lg font-semibold">{t('availableTitle', { length })}</h2>
          <p className="text-sm text-muted-foreground">{t('availableLead')}</p>
          <p data-testid="trial-limits" className="text-sm text-muted-foreground">
            {t('availableLimits')}
          </p>
          <FormFailure failure={form.failure} />
          <div>
            <Button
              disabled={form.pending}
              onClick={() => {
                void form.run({})
              }}
            >
              <PendingLabel pending={form.pending} label={t('start')} pendingLabel={t('starting')} />
            </Button>
          </div>
        </section>
      )
    case TRIAL_STATE.Running:
      return trial.endsAt === null ? null : (
        <p role="status" data-testid="trial-running" className="rounded-lg border p-4 text-sm">
          {t('running', { time: time(trial.endsAt) })}
        </p>
      )
    case TRIAL_STATE.Used:
      return (
        <p data-testid="trial-used" className="text-sm text-muted-foreground">
          {t('used')}
        </p>
      )
    case TRIAL_STATE.Covered:
      return null
  }
}
