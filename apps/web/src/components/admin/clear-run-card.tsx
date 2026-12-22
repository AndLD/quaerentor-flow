'use client'

import { CLEARING_CONFIRMATION_MINUTES, clearRunRequestSchema, type RunToClear } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useEffect, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { PendingLabel } from '@/components/account/pending-label'
import { useZonedTime } from '@/lib/time/use-zoned-time'

/** How often and how many times the page asks whether the run is gone, which the runner does in its next seconds. */
const CHECK_EVERY_MS = 2000
const CHECKS = 15
const NOT_FOUND = 404

/**
 * Clearing a run ([administration](../../../../../docs/product/administration.md#clearing-a-run)): the first request shows what goes and
 * what stays and changes nothing; the same admin confirms within 10 minutes. Then the runner takes the messages down and deletes the run, and
 * the page waits until the run is gone.
 */
export function ClearRunCard({
  botId,
  runId,
  timeZone
}: {
  botId: string
  runId: string
  timeZone: string
}): JSX.Element {
  const t = useTranslations('AdminBots.clear')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const [shown, setShown] = useState<RunToClear | null>(null)
  const [again, setAgain] = useState(false)
  const [queued, setQueued] = useState(false)
  const [gone, setGone] = useState(false)
  const [waited, setWaited] = useState(false)
  const params = { params: { path: { botId, runId } } }
  const ask = useApiForm({
    schema: clearRunRequestSchema,
    send: (body) => api.POST('/admin/bots/{botId}/runs/{runId}/clear', { ...params, body }),
    onSuccess: ({ confirm }, answer) => {
      if (answer.outcome === 'queued') {
        setQueued(true)
        return
      }
      // A confirmation that was shown again says the run changed, or the time passed
      setAgain(confirm === true)
      setShown(answer.shown)
    }
  })

  useEffect(() => {
    if (!queued) return
    let left = CHECKS
    const timer = setInterval(() => {
      left -= 1
      void api
        .GET('/admin/bots/{botId}/runs/{runId}', params)
        .then(({ response }) => {
          if (response.status === NOT_FOUND) {
            clearInterval(timer)
            setGone(true)
          } else {
            router.refresh()
          }
        })
        // A check that failed to reach the API is the next check's to make good
        .catch(() => undefined)
      if (left <= 0) {
        clearInterval(timer)
        setWaited(true)
      }
    }, CHECK_EVERY_MS)
    return () => {
      clearInterval(timer)
    }
    // The ids never change for the page
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queued])

  if (gone) {
    return (
      <SettingsCard title={t('title')}>
        <p role="status">{t('gone')}</p>
        <Button
          variant="outline"
          onClick={() => {
            router.push(`/admin/bots/${botId}`)
          }}
        >
          {t('toBot')}
        </Button>
      </SettingsCard>
    )
  }
  return (
    <SettingsCard title={t('title')} lead={t('lead')}>
      {queued ? (
        <p role="status">{waited ? t('waited') : t('asked')}</p>
      ) : shown === null ? (
        <Button
          variant="outline"
          disabled={ask.pending}
          onClick={() => {
            void ask.run({})
          }}
        >
          <PendingLabel pending={ask.pending} label={t('show')} pendingLabel={t('working')} />
        </Button>
      ) : (
        <Shown
          shown={shown}
          timeZone={timeZone}
          again={again}
          pending={ask.pending}
          onConfirm={() => {
            void ask.run({ confirm: true })
          }}
          onCancel={() => {
            setShown(null)
            setAgain(false)
          }}
        />
      )}
      {queued && waited && (
        <Button
          variant="outline"
          onClick={() => {
            setQueued(false)
            setWaited(false)
            setShown(null)
          }}
        >
          {t('askAgain')}
        </Button>
      )}
      <FormFailure failure={ask.failure} />
    </SettingsCard>
  )
}

/** What clearing the run takes, and the button that confirms it. */
function Shown({
  shown,
  again,
  pending,
  onConfirm,
  onCancel,
  timeZone
}: {
  shown: RunToClear
  again: boolean
  pending: boolean
  onConfirm: () => void
  onCancel: () => void
  timeZone: string
}): JSX.Element {
  const t = useTranslations('AdminBots.clear')
  const bots = useTranslations('Bots')
  const posts = useTranslations('Runs.posts.state')
  const { time: when } = useZonedTime(timeZone)
  return (
    <div className="grid gap-3">
      {again && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {t('shownAgain')}
        </p>
      )}
      <dl className="grid gap-2 text-sm">
        <Fact
          label={t('run')}
          value={t('runValue', {
            when: when(shown.createdAt),
            state: bots(`runState.${shown.state}`)
          })}
        />
        <Fact
          label={t('posts')}
          value={
            shown.posts.length === 0
              ? t('noPosts')
              : shown.posts
                  .map((post) =>
                    t('post', { channel: post.channel, state: posts(post.state), messages: post.messages })
                  )
                  .join('; ')
          }
        />
        <Fact label={t('records')} value={t('recordsValue', { candidates: shown.candidates, items: shown.items })} />
        <Fact label={t('outletsGo')} value={shown.outlets.goes.join(', ') || t('none')} />
        <Fact label={t('outletsStay')} value={shown.outlets.stays.join(', ') || t('none')} />
      </dl>
      <p className="text-sm">{shown.isNewest ? t('newest') : t('older')}</p>
      <p className="text-sm text-muted-foreground">{t('stays')}</p>
      <p className="text-sm">{t('confirmLead', { minutes: CLEARING_CONFIRMATION_MINUTES })}</p>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="destructive"
          className="h-auto min-h-9 max-w-full min-w-0 whitespace-normal [overflow-wrap:anywhere]"
          disabled={pending}
          onClick={onConfirm}
        >
          <PendingLabel pending={pending} label={t('confirm')} pendingLabel={t('working')} />
        </Button>
        <Button variant="outline" onClick={onCancel}>
          {t('cancel')}
        </Button>
      </div>
    </div>
  )
}

function Fact({ label, value }: { label: string; value: string }): JSX.Element {
  return (
    <div className="grid gap-1">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="break-words">{value}</dd>
    </div>
  )
}
