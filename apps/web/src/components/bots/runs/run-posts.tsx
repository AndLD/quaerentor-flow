'use client'

import { DELIVERY_STATE, type RunDetail, RUN_STATE, type RunState } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useEffect, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { FormStatus } from '@/components/account/form-status'
import { PostMessage } from '@/components/bots/post/post-messages'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { useRunTime } from './use-run-time'

const NOTHING = z.object({})

/** How often and how many times the page asks again after a resend or a take-down, which the runner does later. */
const REFRESH_EVERY_MS = 2000
const REFRESHES = 10

interface RunPostsProps {
  botId: string
  runId: string
  state: RunState
  /** A preview's posts go to no channel. */
  preview: boolean
  posts: RunDetail['posts']
  timeZone: string
}

/** A run's post in each channel, with where it stands, and the ways to send it again or to take it down. */
export function RunPosts({ botId, runId, state, preview, posts, timeZone }: RunPostsProps): JSX.Element {
  const t = useTranslations('Runs.posts')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const [asked, setAsked] = useState<'resend' | 'takeDown' | null>(null)
  const [confirming, setConfirming] = useState(false)
  const params = { params: { path: { botId, runId } } }

  useEffect(() => {
    if (asked === null) return
    let left = REFRESHES
    const timer = setInterval(() => {
      left -= 1
      if (left <= 0) clearInterval(timer)
      router.refresh()
    }, REFRESH_EVERY_MS)
    return () => {
      clearInterval(timer)
    }
  }, [asked, router])

  const resend = useApiForm({
    schema: NOTHING,
    send: () => api.POST('/bots/{botId}/runs/{runId}/resend', params),
    onSuccess: () => {
      setAsked('resend')
    }
  })
  const takeDown = useApiForm({
    schema: NOTHING,
    send: () => api.POST('/bots/{botId}/runs/{runId}/take-down', params),
    onSuccess: () => {
      setConfirming(false)
      setAsked('takeDown')
    }
  })
  const out = posts.some((post) => post.state === DELIVERY_STATE.Delivered || post.state === DELIVERY_STATE.Partly)
  const canResend = state === RUN_STATE.NotDelivered

  return (
    <SettingsCard title={t('title')} lead={preview ? t('previewLead') : t('lead')}>
      {posts.length === 0 && <p>{t('none')}</p>}
      {posts.map((post) => (
        <Post key={post.destinationId} post={post} preview={preview} timeZone={timeZone} />
      ))}
      {canResend && (
        <Button className="w-fit" disabled={resend.pending} onClick={() => void resend.run({})}>
          {resend.pending ? t('working') : t('resend')}
        </Button>
      )}
      {out &&
        (confirming ? (
          <div role="group" aria-label={t('confirm')} className="grid gap-3">
            <p>{t('confirm')}</p>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                className="border-destructive text-destructive"
                disabled={takeDown.pending}
                onClick={() => void takeDown.run({})}
              >
                {takeDown.pending ? t('working') : t('yes')}
              </Button>
              <Button
                variant="ghost"
                disabled={takeDown.pending}
                onClick={() => {
                  setConfirming(false)
                }}
              >
                {t('no')}
              </Button>
            </div>
          </div>
        ) : (
          <Button
            variant="outline"
            className="w-fit border-destructive text-destructive"
            onClick={() => {
              setConfirming(true)
            }}
          >
            {t('takeDown')}
          </Button>
        ))}
      <FormStatus text={asked === null ? null : t(`asked.${asked}`)} />
      <FormFailure failure={resend.failure ?? takeDown.failure} />
    </SettingsCard>
  )
}

interface PostProps {
  post: RunDetail['posts'][number]
  preview: boolean
  timeZone: string
}

function Post({ post, preview, timeZone }: PostProps): JSX.Element {
  const t = useTranslations('Runs.posts')
  const when = useRunTime(timeZone)
  const { channel, state, error, messages, deliveredAt, deletedAt } = post
  return (
    <section aria-label={channel} className="grid min-w-0 gap-2">
      <h3 className="font-semibold break-all">{channel}</h3>
      <p>{preview ? t('previewed') : t(`state.${state}`)}</p>
      {deliveredAt !== undefined && (
        <p className="text-sm text-muted-foreground">{t('sentAt', { when: when(deliveredAt) })}</p>
      )}
      {deletedAt !== undefined && (
        <p className="text-sm text-muted-foreground">{t('deletedAt', { when: when(deletedAt) })}</p>
      )}
      {error !== undefined && <p className="text-sm break-words text-destructive">{error}</p>}
      {messages.map((message, index) => (
        <PostMessage key={index} kind={message.kind} body={message.body}>
          {message.unknown && <p className="text-sm text-destructive">{t('unknown')}</p>}
          {!message.sent && !message.unknown && state !== DELIVERY_STATE.Pending && (
            <p className="text-sm text-destructive">{t('unsent')}</p>
          )}
        </PostMessage>
      ))}
    </section>
  )
}
