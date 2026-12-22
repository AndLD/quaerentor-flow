'use client'

import { type Bot, BOT_STATE } from '@quaerentor/contracts'
import { useFormatter, useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { Link, useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { hasNoLiveDestination } from '@/lib/bots/channel-mode'
import { useApiForm } from '@/lib/forms/use-api-form'

const NOTHING = z.object({})

/** The end of the guide (task 21.6): the bot switched on, and the time of its first scheduled run, or what keeps it from running. */
export function SwitchOn({ bot, timeZone }: { bot: Bot; timeZone: string }): JSX.Element {
  const t = useTranslations('Guide.real.schedule')
  const format = useFormatter()
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const resume = useApiForm({
    schema: NOTHING,
    send: () => api.POST('/bots/{botId}/resume', { params: { path: { botId: bot.id } } }),
    onSuccess: () => {
      router.refresh()
    }
  })
  const paused = bot.state === BOT_STATE.Paused
  return (
    <SettingsCard title={t('on')}>
      {bot.nextRunAt !== undefined ? (
        <p role="status">
          {t('nextRun', {
            time: format.dateTime(new Date(bot.nextRunAt), { dateStyle: 'medium', timeStyle: 'short', timeZone })
          })}
        </p>
      ) : paused ? (
        <>
          <p>{t('paused')}</p>
          <Button className="w-fit" disabled={resume.pending} onClick={() => void resume.run({})}>
            <PendingLabel pending={resume.pending} label={t('switchOn')} pendingLabel={t('working')} />
          </Button>
        </>
      ) : hasNoLiveDestination(bot.configuration) ? (
        <p>
          {t('noneLive')}{' '}
          <Link href={`/app/bots/${bot.id}/channels`} className="underline underline-offset-4">
            {t('toChannels')}
          </Link>
        </p>
      ) : null}
      <FormFailure failure={resume.failure} />
    </SettingsCard>
  )
}
