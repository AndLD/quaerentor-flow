'use client'

import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { Button } from '@/components/ui/button'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'

const NOTHING = z.object({})

/** Asks to be told by email when a test is possible; once asked, it says so. */
export function WaitButton({ waiting }: { waiting: boolean }): JSX.Element {
  const t = useTranslations('Test')
  const [api] = useState(() => createApiClient())
  const [asked, setAsked] = useState(waiting)
  const wait = useApiForm({
    schema: NOTHING,
    send: () => api.POST('/test-mode/wait'),
    onSuccess: () => {
      setAsked(true)
    }
  })
  if (asked) return <p role="status">{t('waiting')}</p>
  return (
    <>
      <Button variant="outline" className="w-fit" disabled={wait.pending} onClick={() => void wait.run({})}>
        <PendingLabel pending={wait.pending} label={t('notify')} pendingLabel={t('working')} />
      </Button>
      <FormFailure failure={wait.failure} />
    </>
  )
}
