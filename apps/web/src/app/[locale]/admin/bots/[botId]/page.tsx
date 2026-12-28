import { PERMISSION } from '@quaerentor/contracts'
import { notFound } from 'next/navigation'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { BotPanel } from '@/components/admin/bot-panel'
import { UnreadableBot } from '@/components/bots/unreadable-bot'
import { Link } from '@/i18n/navigation'
import { adminPageAt } from '@/lib/admin/pages'
import { readBot, readBotGuests, readBotRuns, readBotSources } from '@/lib/admin/read-admin'
import { UNREADABLE_BOT } from '@/lib/bots/unreadable'
import { AREA_PATH } from '@/lib/session/areas'
import { requireAccount, requireAdminPage } from '@/lib/session/guards'
import { timeZoneName } from '@/lib/settings/time-zones'

/** The way back to the list: an async page cannot use `useTranslations`. */
function BackToBots(): JSX.Element {
  const t = useTranslations('AdminBots')
  return (
    <Link href="/admin/bots" className="tap-line text-sm underline-offset-4 hover:underline">
      {t('back')}
    </Link>
  )
}

/** A bot of any user (task 13.4): read-only, with its owner, its pause, resume and run now, and its runs. */
export default async function BotPage({
  params
}: {
  params: Promise<{ locale: string; botId: string }>
}): Promise<JSX.Element> {
  const { locale, botId } = await params
  const access = await requireAdminPage(locale, adminPageAt('/bots'))
  const account = await requireAccount(locale, AREA_PATH.Admin)
  const canSeeRuns = access.permissions.includes(PERMISSION.RunsView)
  const detail = await readBot(botId)
  if (detail === null) notFound()
  if (detail === UNREADABLE_BOT) return <UnreadableBot back={<BackToBots />} />
  const [runs, sources, guests] = await Promise.all([
    canSeeRuns ? readBotRuns(botId) : Promise.resolve(null),
    readBotSources(botId),
    readBotGuests(botId)
  ])
  return (
    <div className="mx-auto grid max-w-3xl gap-6">
      <BackToBots />
      <BotPanel
        detail={detail}
        runs={runs}
        sources={sources}
        guests={guests ?? []}
        canManage={access.permissions.includes(PERMISSION.BotsManage)}
        canSwitchSources={access.permissions.includes(PERMISSION.LibraryManage)}
        timeZone={timeZoneName(account.timeZone)}
      />
    </div>
  )
}
