'use client'

import type { Bot, Destination } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { Link } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { channelsOf } from '@/lib/bots/digest'
import { useTrySettings } from '@/lib/bots/use-try-settings'
import { useApiForm } from '@/lib/forms/use-api-form'

const NOTHING = z.object({})

/** A post sent to the bot's first channel, so that the look of its posts is seen where they will stand (tasks 21.6 and 21.14). */
export function SendTestPost({ bot }: { bot: Bot }): JSX.Element {
  const t = useTranslations('Guide.real.post')
  const [first] = channelsOf(bot.configuration.destinations)
  if (first === undefined)
    return (
      <SettingsCard title={t('send')}>
        <p>{t('noChannel')}</p>
      </SettingsCard>
    )
  return <SendToChannel bot={bot} channel={first} />
}

function SendToChannel({ bot, channel: first }: { bot: Bot; channel: Destination }): JSX.Element {
  const t = useTranslations('Guide.real.post')
  const [api] = useState(() => createApiClient())
  const [runId, setRunId] = useState<string | null>(null)
  const { body: tries } = useTrySettings(bot.id)
  const post = useApiForm({
    schema: NOTHING,
    send: () =>
      api.POST('/bots/{botId}/destinations/{destinationId}/test-post', {
        params: { path: { botId: bot.id, destinationId: first.id } },
        body: tries
      }),
    onSuccess: (_body, run) => {
      setRunId(run.id)
    }
  })
  return (
    <SettingsCard title={t('send')} lead={t('sendLead', { channel: first.channel })}>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          className="h-auto min-h-9 whitespace-normal"
          disabled={post.pending}
          onClick={() => {
            setRunId(null)
            void post.run({})
          }}
        >
          <PendingLabel pending={post.pending} label={t('button')} pendingLabel={t('sending')} />
        </Button>
        {runId !== null && (
          <Link href={`/app/bots/${bot.id}/runs/${runId}`} className="tap-line text-sm underline underline-offset-4">
            {t('seeRun')}
          </Link>
        )}
      </div>
      {runId !== null && (
        <p role="status" className="text-sm">
          {t('sent')}
        </p>
      )}
      <FormFailure failure={post.failure} />
    </SettingsCard>
  )
}
