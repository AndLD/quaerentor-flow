import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import type { JSX } from 'react'
import { BotStatisticsCard } from '@/components/bots/runs/bot-statistics'
import { RunList } from '@/components/bots/runs/run-list'
import { GuestFrame } from '@/components/bots/sharing/guest-frame'
import { RunsTitle } from '@/components/bots/runs/runs-title'
import { readBotSetup } from '@/lib/bots/read-bots'
import { readStanding } from '@/lib/bots/read-standing'
import { readRuns } from '@/lib/bots/read-runs'
import { readBotStatistics } from '@/lib/bots/read-statistics'
import { AREA_PATH } from '@/lib/session/areas'
import { requireAccount } from '@/lib/session/guards'
import { timeZoneName } from '@/lib/settings/time-zones'

/** A bot's statistics and its runs, newest first. */
export default async function RunsPage({
  params
}: {
  params: Promise<{ locale: string; botId: string }>
}): Promise<JSX.Element> {
  const { locale, botId } = await params
  const account = await requireAccount(locale, AREA_PATH.Cabinet)
  const [bot, runs, statistics, t, standing] = await Promise.all([
    readBotSetup(botId),
    readRuns(botId),
    readBotStatistics(botId),
    getTranslations('Runs'),
    readStanding(botId)
  ])
  if (bot === null || runs === null || statistics === null || standing === null) notFound()
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <RunsTitle href={`/app/bots/${bot.id}`} back={t('back', { name: bot.name })} title={t('title')} />
      <GuestFrame botId={bot.id} standing={standing} />
      <BotStatisticsCard statistics={statistics} />
      <RunList botId={bot.id} runs={runs} timeZone={timeZoneName(account.timeZone)} />
    </div>
  )
}
