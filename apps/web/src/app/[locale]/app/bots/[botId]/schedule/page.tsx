import { notFound } from 'next/navigation'
import type { JSX } from 'react'
import { EditorTitle } from '@/components/bots/editor-title'
import { GuestFrame } from '@/components/bots/sharing/guest-frame'
import { mayEdit } from '@/lib/bots/read-standing'
import { ScheduleForm } from '@/components/bots/schedule/schedule-form'
import { DraftEditor } from '@/components/bots/draft/draft-scope'
import { readEditedBot } from '@/lib/bots/edited-bot'
import { readLimits } from '@/lib/limits/read-limits'
import { AREA_PATH } from '@/lib/session/areas'
import { requireAccount } from '@/lib/session/guards'
import { timeZoneChoices } from '@/lib/settings/time-zones'

/** The editor of when a bot runs and of how long its posts stay. */
export default async function SchedulePage({
  params,
  searchParams
}: {
  params: Promise<{ locale: string; botId: string }>
  searchParams: Promise<{ live?: string }>
}): Promise<JSX.Element> {
  const { locale, botId } = await params
  const { live } = await searchParams
  await requireAccount(locale, AREA_PATH.Cabinet)
  const [edited, { limits }] = await Promise.all([readEditedBot(botId, live !== undefined), readLimits()])
  if (edited === null) notFound()
  const { bot, scope, standing } = edited
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <EditorTitle bot={bot} editor="schedule" />
      <GuestFrame botId={bot.id} standing={standing} />
      <DraftEditor botId={bot.id} scope={scope} readOnly={!mayEdit(standing)}>
        <ScheduleForm
          bot={bot}
          timeZones={timeZoneChoices(Intl.supportedValuesOf('timeZone'), bot.configuration.timeZone)}
          runLimit={limits.runsPer24Hours}
          dayLimit={limits.retentionDays}
        />
      </DraftEditor>
    </div>
  )
}
