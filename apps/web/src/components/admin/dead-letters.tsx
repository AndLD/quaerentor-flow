'use client'

import type { DeadLetterEntry } from '@quaerentor/contracts'
import { useFormatter, useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { type Column, DataTable } from '@/components/data/data-table'
import { Button } from '@/components/ui/button'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'

const NOTHING = z.object({})

/** The retry and the drop of one dead letter; the drop asks once more. */
function LetterActions({ letter }: { letter: DeadLetterEntry }): JSX.Element {
  const t = useTranslations('AdminDashboard.dead')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const [confirming, setConfirming] = useState(false)
  const body = { queue: letter.queue, id: letter.id }
  const retry = useApiForm({
    schema: NOTHING,
    send: () => api.POST('/admin/queues/retry-job', { body }),
    onSuccess: () => {
      router.refresh()
    }
  })
  const drop = useApiForm({
    schema: NOTHING,
    send: () => api.POST('/admin/queues/drop-job', { body }),
    onSuccess: () => {
      router.refresh()
    }
  })
  return (
    <div className="grid justify-items-start gap-2">
      <Button
        variant="outline"
        size="sm"
        disabled={retry.pending}
        aria-label={t('retryOf', { id: letter.id })}
        onClick={() => void retry.run({})}
      >
        <PendingLabel pending={retry.pending} label={t('retry')} pendingLabel={t('working')} />
      </Button>
      <Button
        variant={confirming ? 'destructive' : 'outline'}
        size="sm"
        disabled={drop.pending}
        aria-label={t(confirming ? 'confirmDropOf' : 'dropOf', { id: letter.id })}
        onClick={() => {
          if (confirming) void drop.run({})
          else setConfirming(true)
        }}
      >
        <PendingLabel
          pending={drop.pending}
          label={t(confirming ? 'confirmDrop' : 'drop')}
          pendingLabel={t('working')}
        />
      </Button>
      <FormFailure failure={retry.failure ?? drop.failure} />
    </div>
  )
}

/** The jobs that failed for good, the newest of each queue; with `queues.manage` each may be tried again or dropped. */
export function DeadLetters({ letters, manages }: { letters: DeadLetterEntry[]; manages: boolean }): JSX.Element {
  const t = useTranslations('AdminDashboard.dead')
  const format = useFormatter()
  const columns: [Column<DeadLetterEntry>, ...Column<DeadLetterEntry>[]] = [
    {
      key: 'job',
      heading: t('job'),
      cell: (letter) => (
        <span className="grid gap-1 break-all">
          <span>{letter.id}</span>
          <span className="text-muted-foreground">{letter.queue}</span>
        </span>
      )
    },
    {
      key: 'at',
      heading: t('at'),
      cell: ({ failedAt }) =>
        failedAt === null
          ? '—'
          : format.dateTime(new Date(failedAt), { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' })
    },
    { key: 'reason', heading: t('reason'), cell: (letter) => <span className="break-words">{letter.reason}</span> },
    ...(manages
      ? [
          {
            key: 'actions',
            heading: t('actions'),
            actions: true,
            cell: (letter: DeadLetterEntry) => <LetterActions letter={letter} />
          }
        ]
      : [])
  ]
  return (
    <section className="grid gap-4" aria-labelledby="dead-letters">
      <h2 id="dead-letters" className="text-lg font-semibold">
        {t('title')}
      </h2>
      {letters.length === 0 ? (
        <p className="text-muted-foreground">{t('none')}</p>
      ) : (
        <DataTable
          label={t('table')}
          columns={columns}
          rows={letters}
          rowKey={(letter) => `${letter.queue}:${letter.id}`}
        />
      )}
    </section>
  )
}
