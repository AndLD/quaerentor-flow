import { MAX_VERSION_NUMBER } from '@quaerentor/contracts'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import type { JSX } from 'react'
import { RunsTitle } from '@/components/bots/runs/runs-title'
import { VersionList } from '@/components/bots/versions/version-list'
import { historyOpenToUsers } from '@/lib/bots/history-access'
import { readBotSetup } from '@/lib/bots/read-bots'
import { readBotVersions } from '@/lib/bots/read-versions'
import { AREA_PATH } from '@/lib/session/areas'
import { requireAccount } from '@/lib/session/guards'
import { timeZoneName } from '@/lib/settings/time-zones'

/** The versions of a bot's settings, the newest first and in pages: what changed in each, and whether the change was automatic (I-204). */
export default async function VersionsPage({
  params,
  searchParams
}: {
  params: Promise<{ locale: string; botId: string }>
  searchParams: Promise<{ after?: string }>
}): Promise<JSX.Element> {
  const { locale, botId } = await params
  if (!historyOpenToUsers()) notFound()
  const { after } = await searchParams
  const account = await requireAccount(locale, AREA_PATH.Cabinet)
  const cursor =
    after !== undefined && /^[1-9]\d{0,9}$/.test(after) && Number(after) <= MAX_VERSION_NUMBER
      ? Number(after)
      : undefined
  const [bot, page, t] = await Promise.all([
    readBotSetup(botId),
    readBotVersions(botId, cursor),
    getTranslations('BotVersions')
  ])
  if (bot === null || page === null) notFound()
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <RunsTitle href={`/app/bots/${bot.id}`} back={t('back', { name: bot.name })} title={t('title')} />
      <p className="text-sm text-muted-foreground">{t('lead')}</p>
      <VersionList
        page={page}
        timeZone={timeZoneName(account.timeZone)}
        versionHref={(version) => `/app/bots/${bot.id}/versions/${String(version)}`}
        olderHref={(older) => `/app/bots/${bot.id}/versions?after=${String(older)}`}
      />
    </div>
  )
}
