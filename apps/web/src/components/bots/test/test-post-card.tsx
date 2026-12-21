'use client'

import { SETUP_STEP, TEST_POST_STATE, type TestPostStatus } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useEffect, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { SetupMarks } from '@/components/guide/setup-mark'
import { StartLink } from '@/components/settings/telegram-card'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { useTelegramLink } from '@/lib/telegram/use-telegram-link'

const NOTHING = z.object({})
const REFRESH_EVERY_MS = 2000
const REFRESHES = 10

/**
 * "Send it to my Telegram" before the private chat is joined: the press gives the link to press Start by, and the post goes there as soon as
 * the chat is joined.
 */
function JoinAndSend({ onJoined }: { onJoined: () => void }): JSX.Element {
  const t = useTranslations('Test.chat')
  const router = useRouter()
  const { url, waiting, pending, failed, ended, taken, join } = useTelegramLink(() => {
    onJoined()
    router.refresh()
  })
  return (
    <>
      <p>{t('join')}</p>
      {taken && <p role="alert">{t('taken')}</p>}
      {waiting && url !== undefined && <StartLink url={url} />}
      {ended && <p role="status">{t('ended')}</p>}
      {!waiting && (
        <Button className="h-auto min-h-9 w-fit whitespace-normal" disabled={pending} onClick={() => void join(taken)}>
          <PendingLabel pending={pending} label={t('send')} pendingLabel={t('working')} />
        </Button>
      )}
      {failed && (
        <p role="alert" className="text-sm text-destructive">
          {t('joinFailed')}
        </p>
      )}
    </>
  )
}

/** The post of a test run in the user's private chat: whether it went there, and a press that sends the one that is ready. */
export function TestPostCard({
  botId,
  runId,
  status,
  fresh = false
}: {
  botId: string
  runId: string
  status: TestPostStatus
  /** The run ended a moment ago: the runner may be about to send its post by itself. */
  fresh?: boolean
}): JSX.Element {
  const t = useTranslations('Test.chat')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const [asked, setAsked] = useState(false)
  const [gaveUp, setGaveUp] = useState(false)
  const sent = status.sent?.state
  const due = sent === TEST_POST_STATE.Sending || (asked && sent !== TEST_POST_STATE.Sent)
  const waiting = !gaveUp && (due || (fresh && status.chatJoined && sent === undefined))

  // The runner sends it: the page asks again until it says so
  useEffect(() => {
    if (!waiting) return
    let left = REFRESHES
    const timer = setInterval(() => {
      left -= 1
      // The button comes back: a post that has not arrived by now may be asked for again
      if (left <= 0) {
        clearInterval(timer)
        setGaveUp(true)
      }
      router.refresh()
    }, REFRESH_EVERY_MS)
    return () => {
      clearInterval(timer)
    }
  }, [waiting, router])

  const send = useApiForm({
    schema: NOTHING,
    send: () => api.POST('/bots/{botId}/runs/{runId}/test-post', { params: { path: { botId, runId } } }),
    onSuccess: () => {
      setAsked(true)
      setGaveUp(false)
      router.refresh()
    }
  })

  return (
    <SettingsCard title={t('title')}>
      {!status.chatJoined && <JoinAndSend onJoined={() => void send.run({})} />}
      {status.chatJoined && sent === TEST_POST_STATE.Sent && (
        <>
          <p role="status">{t('sent')}</p>
          <SetupMarks steps={[SETUP_STEP.SentToTelegram]} />
        </>
      )}
      {status.chatJoined && sent !== TEST_POST_STATE.Sent && (
        <>
          {sent === TEST_POST_STATE.Failed && <p className="text-sm text-destructive">{t('failed')}</p>}
          {waiting ? (
            <p role="status">{t('sending')}</p>
          ) : (
            <Button className="w-fit" disabled={send.pending} onClick={() => void send.run({})}>
              <PendingLabel pending={send.pending} label={t('send')} pendingLabel={t('working')} />
            </Button>
          )}
        </>
      )}
      <FormFailure failure={send.failure} />
    </SettingsCard>
  )
}
