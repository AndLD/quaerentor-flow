import { MAX_VERSION_NUMBER } from '@quaerentor/contracts'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import type { JSX } from 'react'
import { RunsTitle } from '@/components/bots/runs/runs-title'
import { VersionDetail } from '@/components/bots/versions/version-detail'
import { historyOpenToUsers } from '@/lib/bots/history-access'
import { readBotSetup } from '@/lib/bots/read-bots'
import { readBotVersion } from '@/lib/bots/read-versions'
import { AREA_PATH } from '@/lib/session/areas'
import { requireAccount } from '@/lib/session/guards'
import { timeZoneName } from '@/lib/settings/time-zones'

/** One version of a bot's settings opened: what each place that it changed was before it and is after it (I-204). */
export default async function VersionPage({
  params
}: {
  params: Promise<{ locale: string; botId: string; version: string }>
}): Promise<JSX.Element> {
  const { locale, botId, version } = await params
  if (!historyOpenToUsers()) notFound()
  const account = await requireAccount(locale, AREA_PATH.Cabinet)
  if (!/^[1-9]\d{0,9}$/.test(version) || Number(version) > MAX_VERSION_NUMBER) notFound()
  const [bot, opened, t] = await Promise.all([
    readBotSetup(botId),
    readBotVersion(botId, Number(version)),
    getTranslations('BotVersions')
  ])
  if (bot === null || opened === null) notFound()
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <RunsTitle
        href={`/app/bots/${bot.id}/versions`}
        back={t('toList')}
        title={t('version', { version: opened.version })}
      />
      <VersionDetail
        version={opened}
        timeZone={timeZoneName(account.timeZone)}
        versionHref={(each) => `/app/bots/${bot.id}/versions/${String(each)}`}
        runHref={(runId) => `/app/bots/${bot.id}/runs/${runId}`}
      />
    </div>
  )
}
