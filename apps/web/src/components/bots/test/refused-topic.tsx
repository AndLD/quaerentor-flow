'use client'

import type { TopicRefusal } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { Button } from '@/components/ui/button'
import { Link } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { editorPath } from '@/lib/bots/bot-editors'
import { useApiForm } from '@/lib/forms/use-api-form'

const NOTHING = z.object({})

/**
 * A topic the test mode does not serve (record 0013): which and why, the way to change it, and the report of a wrong refusal, which the admins
 * see.
 */
export function RefusedTopic({ botId, refusal }: { botId: string; refusal: TopicRefusal }): JSX.Element {
  const t = useTranslations('Test.refused')
  const [api] = useState(() => createApiClient())
  const [reported, setReported] = useState(refusal.reported)
  const report = useApiForm({
    schema: NOTHING,
    send: () => api.POST('/bots/{botId}/test-refusal/report', { params: { path: { botId } } }),
    onSuccess: () => {
      setReported(true)
    }
  })
  return (
    <div role="group" aria-label={t('title')} className="grid gap-3">
      <p className="font-medium">{t('title')}</p>
      {refusal.topic !== '' && (
        <p data-selectable className="break-words">
          {t('topic', { topic: refusal.topic })}
        </p>
      )}
      <p>{t(`kind.${refusal.kind}`)}</p>
      <p className="text-sm text-muted-foreground">{t('news')}</p>
      <Link href={editorPath(botId, 'search')} className="tap-line w-fit font-medium underline underline-offset-4">
        {t('change')}
      </Link>
      {reported ? (
        <p role="status" className="text-sm text-muted-foreground">
          {t('reported')}
        </p>
      ) : (
        <Button variant="outline" className="w-fit" disabled={report.pending} onClick={() => void report.run({})}>
          <PendingLabel pending={report.pending} label={t('report')} pendingLabel={t('reporting')} />
        </Button>
      )}
      <FormFailure failure={report.failure} />
    </div>
  )
}
