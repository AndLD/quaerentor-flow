'use client'

import {
  type AdminQueues,
  type FailedJobsOfQueue,
  failedJobsActionSchema,
  FAILED_JOBS_LISTED
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { type Column, DataTable } from '@/components/data/data-table'
import { Button } from '@/components/ui/button'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { useDeadLetterColumns } from './dead-letters'

type Action = 'retry' | 'drop'

/** All the failed jobs of one queue tried again, or dropped, each after a second press; the answer says how many. */
function QueueActions({ queue, onDone }: { queue: FailedJobsOfQueue; onDone: (message: string) => void }): JSX.Element {
  const t = useTranslations('AdminQueues')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const [confirming, setConfirming] = useState<Action | null>(null)
  const body = { queue: queue.name }
  const finished = (action: Action, count: number): void => {
    setConfirming(null)
    onDone(t(action === 'retry' ? 'retried' : 'dropped', { count }))
    router.refresh()
  }
  const retry = useApiForm({
    schema: failedJobsActionSchema,
    send: (sent) => api.POST('/admin/queues/retry-all', { body: sent }),
    onSuccess: (_sent, answer) => {
      finished('retry', answer.count)
    }
  })
  const drop = useApiForm({
    schema: failedJobsActionSchema,
    send: (sent) => api.POST('/admin/queues/drop-all', { body: sent }),
    onSuccess: (_sent, answer) => {
      finished('drop', answer.count)
    }
  })
  const press = (action: Action, form: typeof retry): void => {
    onDone('')
    if (confirming === action) void form.run(body)
    else setConfirming(action)
  }
  return (
    <div className="grid justify-items-start gap-2">
      <div className="flex flex-wrap gap-2">
        <Button
          variant={confirming === 'retry' ? 'default' : 'outline'}
          size="sm"
          disabled={retry.pending || drop.pending}
          aria-label={t(confirming === 'retry' ? 'confirmRetryAllOf' : 'retryAllOf', { name: queue.name })}
          onClick={() => {
            press('retry', retry)
          }}
        >
          <PendingLabel
            pending={retry.pending}
            label={t(confirming === 'retry' ? 'confirmRetryAll' : 'retryAll')}
            pendingLabel={t('working')}
          />
        </Button>
        <Button
          variant={confirming === 'drop' ? 'destructive' : 'outline'}
          size="sm"
          disabled={retry.pending || drop.pending}
          aria-label={t(confirming === 'drop' ? 'confirmDropAllOf' : 'dropAllOf', { name: queue.name })}
          onClick={() => {
            press('drop', drop)
          }}
        >
          <PendingLabel
            pending={drop.pending}
            label={t(confirming === 'drop' ? 'confirmDropAll' : 'dropAll')}
            pendingLabel={t('working')}
          />
        </Button>
        {confirming !== null && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setConfirming(null)
            }}
          >
            {t('cancel')}
          </Button>
        )}
      </div>
      <FormFailure failure={retry.failure ?? drop.failure} />
    </div>
  )
}

/** A queue with failed jobs: how many, the newest ones with their own retry and drop, and the retry and the drop of all. */
function FailedJobsOfQueueSection({
  queue,
  timeZone,
  onDone
}: {
  queue: FailedJobsOfQueue
  timeZone: string
  onDone: (message: string) => void
}): JSX.Element {
  const t = useTranslations('AdminQueues')
  const columns = useDeadLetterColumns(true, timeZone)
  const heading = `failed-${queue.name}`
  return (
    <section className="grid gap-3" aria-labelledby={heading}>
      <h3 id={heading} className="font-medium">
        {queue.name}
      </h3>
      <p className="text-sm text-muted-foreground">
        {queue.failed > queue.jobs.length
          ? t('listedOf', { shown: queue.jobs.length, failed: queue.failed })
          : t('listed', { failed: queue.failed })}
      </p>
      <QueueActions queue={queue} onDone={onDone} />
      <DataTable
        label={t('jobsOf', { name: queue.name })}
        columns={columns}
        rows={queue.jobs}
        rowKey={(job) => job.id}
      />
    </section>
  )
}

/** Every queue with what it holds and how many runners take it, then each queue that has failed jobs with all of them to handle (task 13.12). */
export function QueuesPanel({ queues, timeZone }: { queues: AdminQueues; timeZone: string }): JSX.Element {
  const t = useTranslations('AdminQueues')
  // What the last press did stays here, since the section of a queue is gone once its failed jobs are
  const [done, setDone] = useState('')
  if (!queues.reachable) return <p className="text-muted-foreground">{t('unreachable')}</p>
  const columns: [Column<FailedJobsOfQueue>, ...Column<FailedJobsOfQueue>[]] = [
    { key: 'name', heading: t('name'), cell: (queue) => queue.name },
    ...(['waiting', 'active', 'delayed', 'failed', 'runners'] as const).map((count) => ({
      key: count,
      heading: t(count),
      cell: (queue: FailedJobsOfQueue) => queue[count]
    }))
  ]
  const failing = queues.queues.filter(({ failed }) => failed > 0)
  return (
    <div className="grid gap-6">
      <DataTable label={t('table')} columns={columns} rows={queues.queues} rowKey={(queue) => queue.name} />
      <section className="grid gap-4" aria-labelledby="failed-jobs">
        <h2 id="failed-jobs" className="text-lg font-semibold">
          {t('failedTitle')}
        </h2>
        <p className="text-sm text-muted-foreground">{t('failedLead', { listed: FAILED_JOBS_LISTED })}</p>
        <p role="status" className="text-sm font-medium">
          {done}
        </p>
        {failing.length === 0 ? (
          <p className="text-muted-foreground">{t('none')}</p>
        ) : (
          failing.map((queue) => (
            <FailedJobsOfQueueSection key={queue.name} queue={queue} timeZone={timeZone} onDone={setDone} />
          ))
        )}
      </section>
    </div>
  )
}
