import type { Bot, Run } from '@quaerentor/contracts'
import { notFound } from 'next/navigation'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { BotControls } from '@/components/bots/bot-controls'
import { BotFacts } from '@/components/bots/bot-facts'
import { CopyCard } from '@/components/bots/copy-card'
import { DeleteCard } from '@/components/bots/delete-card'
import { RenameCard } from '@/components/bots/rename-card'
import { SetupCard } from '@/components/bots/setup-card'
import { SettingsCard } from '@/components/settings/settings-card'
import { Link } from '@/i18n/navigation'
import { readBot } from '@/lib/bots/read-bots'
import { readLimits } from '@/lib/limits/read-limits'
import { AREA_PATH } from '@/lib/session/areas'
import { requireAccount } from '@/lib/session/guards'
import { timeZoneName } from '@/lib/settings/time-zones'

/** The title of the page with the way back: an async page cannot use `useTranslations`. */
function BotTitle({ bot }: { bot: Bot }): JSX.Element {
  const t = useTranslations('Bots')
  return (
    <header className="grid gap-2">
      <Link href="/app/bots" className="text-sm underline-offset-4 hover:underline">
        {t('back')}
      </Link>
      <h1 data-selectable className="text-2xl font-semibold break-words">
        {bot.name}
      </h1>
    </header>
  )
}

export default async function BotPage({
  params
}: {
  params: Promise<{ locale: string; botId: string }>
}): Promise<JSX.Element> {
  const { locale, botId } = await params
  const account = await requireAccount(locale, AREA_PATH.Cabinet)
  const [found, usage] = await Promise.all([readBot(botId), readLimits()])
  if (found === null) notFound()
  const { bot, lastRun } = found
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <BotTitle bot={bot} />
      <StateCard bot={bot} lastRun={lastRun} timeZone={timeZoneName(account.timeZone)} />
      <BotControls botId={bot.id} state={bot.state} />
      <SetupCard botId={bot.id} />
      <RenameCard botId={bot.id} name={bot.name} />
      <CopyCard botId={bot.id} name={bot.name} botLimit={usage.limits.bots} />
      <DeleteCard botId={bot.id} name={bot.name} />
    </div>
  )
}

function StateCard({ bot, lastRun, timeZone }: { bot: Bot; lastRun: Run | null; timeZone: string }): JSX.Element {
  const t = useTranslations('Bots')
  return (
    <SettingsCard title={t('stateLabel')}>
      <BotFacts bot={bot} timeZone={timeZone} lastRun={lastRun} />
      <Link href={`/app/bots/${bot.id}/runs`} className="w-fit font-medium underline-offset-4 hover:underline">
        {t('runs')}
      </Link>
    </SettingsCard>
  )
}
