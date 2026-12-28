'use client'

import {
  DELIVERY_STATE,
  DIGEST_CHANNEL,
  type RunDetail,
  type RunReaders,
  RUN_STATE,
  type RunState,
  TEST_POST_DESTINATION
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, type ReactNode, useEffect, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { FormStatus } from '@/components/account/form-status'
import { PostMessage } from '@/components/bots/post/post-messages'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { useZonedTime } from '@/lib/time/use-zoned-time'
import { PendingLabel } from '@/components/account/pending-label'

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
  /** A test run's post is made on the service's keys, for a bot that may have no channel. */
  test?: boolean
  posts: RunDetail['posts']
  timeZone: string
  /** What to say in place of the posts, when there is more to say than that there is none. */
  empty?: ReactNode
  /** What came of the post for the bot's readers: their post is taken down with the rest, though the owner's own chat is off. */
  readers?: RunReaders | undefined
}

/** A run's post in each channel, with where it stands, and the ways to send it again or to take it down. */
export function RunPosts({
  botId,
  runId,
  state,
  preview,
  test = false,
  posts,
  timeZone,
  empty,
  readers
}: RunPostsProps): JSX.Element {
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
  const out =
    posts.some((post) => post.state === DELIVERY_STATE.Delivered || post.state === DELIVERY_STATE.Partly) ||
    (readers?.reached ?? 0) > 0
  // A published run's post may still miss messages in a channel; while it is publishing, the service sends them itself
  const restMissing = state === RUN_STATE.Published && posts.some(missesRest)
  const canResend = state === RUN_STATE.NotDelivered || restMissing

  return (
    <SettingsCard title={t('title')} lead={test ? t('testLead') : preview ? t('previewLead') : t('lead')}>
      {posts.length === 0 && (empty ?? <p>{t('none')}</p>)}
      {posts.map((post) => (
        <Post key={post.destinationId} post={post} runState={state} preview={preview} test={test} timeZone={timeZone} />
      ))}
      {canResend && (
        <Button className="w-fit" disabled={resend.pending} onClick={() => void resend.run({})}>
          <PendingLabel
            pending={resend.pending}
            label={t(restMissing ? 'resendRest' : 'resend')}
            pendingLabel={t('working')}
          />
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
                <PendingLabel pending={takeDown.pending} label={t('yes')} pendingLabel={t('working')} />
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

type ShownPost = RunDetail['posts'][number]

/** Whether a channel misses messages that a resend sends: never the one that got no answer in time. */
function missesRest({ state, messages }: ShownPost): boolean {
  return (
    (state === DELIVERY_STATE.Partly || state === DELIVERY_STATE.Failed) &&
    messages.some((message) => !message.sent && !message.unknown)
  )
}

/** What becomes of the messages a channel misses: sent later by the service, held after a message with no answer, or left to its user. */
function restNote(post: ShownPost, runState: RunState): 'restSoon' | 'restHeld' | null {
  if (!missesRest(post)) return null
  const first = post.messages.findIndex((message) => !message.sent && !message.unknown)
  if (post.messages[first - 1]?.unknown === true) return 'restHeld'
  return runState === RUN_STATE.Publishing ? 'restSoon' : null
}

interface PostProps {
  post: ShownPost
  runState: RunState
  preview: boolean
  test: boolean
  timeZone: string
}

function Post({ post, runState, preview, test, timeZone }: PostProps): JSX.Element {
  const t = useTranslations('Runs.posts')
  const { time: when } = useZonedTime(timeZone)
  const { channel, state, error, messages, deliveredAt, deletedAt } = post
  const note = restNote(post, runState)
  const digest = channel === DIGEST_CHANNEL
  const name = channel === TEST_POST_DESTINATION ? t('testPost') : digest ? t('digest') : channel
  return (
    <section aria-label={name} className="grid min-w-0 gap-2">
      <h3 data-selectable className="font-semibold break-all">
        {name}
      </h3>
      <p>
        {test
          ? t('previewedTest')
          : preview
            ? t('previewed')
            : runState === RUN_STATE.Discarded || runState === RUN_STATE.Expired
              ? t(`inNoChannel.${runState}`)
              : t(`state.${state}`)}
      </p>
      {deliveredAt !== undefined && (
        <p data-selectable className="text-sm text-muted-foreground">
          {t('sentAt', { when: when(deliveredAt) })}
        </p>
      )}
      {deletedAt !== undefined && (
        <p data-selectable className="text-sm text-muted-foreground">
          {t('deletedAt', { when: when(deletedAt) })}
        </p>
      )}
      {missesRest(post) && (
        <p className="text-sm">
          {t('reached', { sent: messages.filter((message) => message.sent).length, total: messages.length })}
        </p>
      )}
      {error !== undefined && (
        <p data-selectable className="text-sm break-words text-destructive">
          {error}
        </p>
      )}
      {note !== null && <p className="text-sm">{t(note)}</p>}
      {digest && deliveredAt !== undefined && state !== DELIVERY_STATE.Deleted && (
        <p className="text-sm text-muted-foreground">{t('digestHours')}</p>
      )}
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
