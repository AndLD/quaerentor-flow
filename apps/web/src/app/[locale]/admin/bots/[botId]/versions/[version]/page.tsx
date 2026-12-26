import { MAX_VERSION_NUMBER, PERMISSION } from '@quaerentor/contracts'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import type { JSX } from 'react'
import { RunsTitle } from '@/components/bots/runs/runs-title'
import { VersionDetail } from '@/components/bots/versions/version-detail'
import { adminPageAt } from '@/lib/admin/pages'
import { readBotVersion } from '@/lib/admin/read-admin'
import { AREA_PATH } from '@/lib/session/areas'
import { requireAccount, requireAdminPage } from '@/lib/session/guards'
import { timeZoneName } from '@/lib/settings/time-zones'

/** One version of a bot's settings in the admin area: what each place that it changed was and is, and the admin who made it (I-205). */
export default async function AdminVersionPage({
  params
}: {
  params: Promise<{ locale: string; botId: string; version: string }>
}): Promise<JSX.Element> {
  const { locale, botId, version } = await params
  const access = await requireAdminPage(locale, adminPageAt('/bots'))
  const account = await requireAccount(locale, AREA_PATH.Admin)
  if (!/^[1-9]\d{0,9}$/.test(version) || Number(version) > MAX_VERSION_NUMBER) notFound()
  const [opened, t] = await Promise.all([readBotVersion(botId, Number(version)), getTranslations('AdminBots')])
  if (opened === null) notFound()
  return (
    <div className="mx-auto grid max-w-3xl gap-6">
      <RunsTitle
        href={`/admin/bots/${botId}/versions`}
        back={t('versionsBack')}
        title={t('versionTitle', { version: opened.version })}
      />
      <VersionDetail
        inAdminArea
        version={opened}
        timeZone={timeZoneName(account.timeZone)}
        versionHref={(each) => `/admin/bots/${botId}/versions/${String(each)}`}
        runHref={
          access.permissions.includes(PERMISSION.RunsView) ? (runId) => `/admin/bots/${botId}/runs/${runId}` : null
        }
      />
    </div>
  )
}
