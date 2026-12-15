import { notFound } from 'next/navigation'
import type { JSX } from 'react'
import { EditorTitle } from '@/components/bots/editor-title'
import { ScheduleForm } from '@/components/bots/schedule/schedule-form'
import { readBotSetup } from '@/lib/bots/read-bots'
import { readLimits } from '@/lib/limits/read-limits'
import { AREA_PATH } from '@/lib/session/areas'
import { requireAccount } from '@/lib/session/guards'
import { timeZoneChoices } from '@/lib/settings/time-zones'

/** The editor of when a bot runs and of how long its posts stay. */
export default async function SchedulePage({
  params
}: {
  params: Promise<{ locale: string; botId: string }>
}): Promise<JSX.Element> {
  const { locale, botId } = await params
  await requireAccount(locale, AREA_PATH.Cabinet)
  const [bot, { limits }] = await Promise.all([readBotSetup(botId), readLimits()])
  if (bot === null) notFound()
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <EditorTitle bot={bot} editor="schedule" />
      <ScheduleForm
        bot={bot}
        timeZones={timeZoneChoices(Intl.supportedValuesOf('timeZone'), bot.configuration.timeZone)}
        runLimit={limits.runsPer24Hours}
        dayLimit={limits.retentionDays}
      />
    </div>
  )
}
