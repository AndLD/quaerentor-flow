'use client'

import type { DeadLetterEntry } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { type Column, DataTable } from '@/components/data/data-table'
import { Button } from '@/components/ui/button'
import { useZonedTime } from '@/lib/time/use-zoned-time'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'

const NOTHING = z.object({})
/** How many of the newest failed jobs the section shows until its button opens the rest. */
const NEWEST_SHOWN = 5

/** The newest first; a job with no time of failure last. */
const newestFirst = (letters: readonly DeadLetterEntry[]): DeadLetterEntry[] =>
  [...letters].sort((a, b) => (b.failedAt ?? '').localeCompare(a.failedAt ?? ''))

/** The retry and the drop of one dead letter; the drop asks once more. */
export function LetterActions({ letter }: { letter: DeadLetterEntry }): JSX.Element {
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

/** The columns of a table of failed jobs: which job, when, why, and with `queues.manage` what to do with it. */
export function useDeadLetterColumns(
  manages: boolean,
  timeZone: string
): [Column<DeadLetterEntry>, ...Column<DeadLetterEntry>[]] {
  const t = useTranslations('AdminDashboard.dead')
  const { time: when } = useZonedTime(timeZone)
  return [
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
      cell: ({ failedAt }) => (failedAt === null ? '—' : when(failedAt))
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
}

/** The jobs that failed for good, the newest few first and the rest behind a button; with `queues.manage` each may be tried again or dropped. */
export function DeadLetters({
  letters,
  manages,
  timeZone
}: {
  letters: DeadLetterEntry[]
  manages: boolean
  timeZone: string
}): JSX.Element {
  const t = useTranslations('AdminDashboard.dead')
  const columns = useDeadLetterColumns(manages, timeZone)
  const [opened, setOpened] = useState(false)
  const newest = newestFirst(letters)
  const folds = newest.length > NEWEST_SHOWN
  const shown = folds && !opened ? newest.slice(0, NEWEST_SHOWN) : newest
  return (
    <section className="grid gap-4" aria-labelledby="dead-letters">
      <h2 id="dead-letters" className="text-lg font-semibold">
        {t('title')}
      </h2>
      {letters.length === 0 ? (
        <p className="text-muted-foreground">{t('none')}</p>
      ) : (
        <>
          <DataTable
            label={t('table')}
            columns={columns}
            rows={shown}
            rowKey={(letter) => `${letter.queue}:${letter.id}`}
          />
          {folds && (
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-sm text-muted-foreground">
                {t('count', { shown: shown.length, total: newest.length })}
              </p>
              <Button
                variant="outline"
                size="sm"
                aria-expanded={opened}
                onClick={() => {
                  setOpened(!opened)
                }}
              >
                {opened ? t('showFewer', { shown: NEWEST_SHOWN }) : t('showAll', { total: newest.length })}
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  )
}
