'use client'

import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { Button } from '@/components/ui/button'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'

const residence = z.object({ outside: z.boolean() })

/** The question of where the user lives, asked once, before anything of theirs is sent on a key of the service (record 0013). */
export function ResidenceQuestion(): JSX.Element {
  const t = useTranslations('Test.residence')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const answer = useApiForm({
    schema: residence,
    send: (body) => api.PUT('/test-mode/residence', { body }),
    onSuccess: () => {
      router.refresh()
    }
  })
  return (
    <div role="group" aria-label={t('question')} className="grid gap-3">
      <p>{t('question')}</p>
      <p className="text-sm text-muted-foreground">{t('notice')}</p>
      <div className="flex flex-wrap gap-2">
        <Button disabled={answer.pending} onClick={() => void answer.run({ outside: true })}>
          {t('elsewhere')}
        </Button>
        <Button variant="outline" disabled={answer.pending} onClick={() => void answer.run({ outside: false })}>
          {t('there')}
        </Button>
      </div>
      <FormFailure failure={answer.failure} />
    </div>
  )
}
