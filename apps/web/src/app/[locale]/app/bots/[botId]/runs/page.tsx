import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import type { JSX } from 'react'
import { RunList } from '@/components/bots/runs/run-list'
import { RunsTitle } from '@/components/bots/runs/runs-title'
import { readBotSetup } from '@/lib/bots/read-bots'
import { readRuns } from '@/lib/bots/read-runs'
import { AREA_PATH } from '@/lib/session/areas'
import { requireAccount } from '@/lib/session/guards'
import { timeZoneName } from '@/lib/settings/time-zones'

/** A bot's runs, newest first. */
export default async function RunsPage({
  params
}: {
  params: Promise<{ locale: string; botId: string }>
}): Promise<JSX.Element> {
  const { locale, botId } = await params
  const account = await requireAccount(locale, AREA_PATH.Cabinet)
  const [bot, runs, t] = await Promise.all([readBotSetup(botId), readRuns(botId), getTranslations('Runs')])
  if (bot === null || runs === null) notFound()
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <RunsTitle href={`/app/bots/${bot.id}`} back={t('back', { name: bot.name })} title={t('title')} />
      <RunList botId={bot.id} runs={runs} timeZone={timeZoneName(account.timeZone)} />
    </div>
  )
}
