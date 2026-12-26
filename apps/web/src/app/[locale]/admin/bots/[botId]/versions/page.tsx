import { MAX_VERSION_NUMBER } from '@quaerentor/contracts'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import type { JSX } from 'react'
import { RunsTitle } from '@/components/bots/runs/runs-title'
import { VersionList } from '@/components/bots/versions/version-list'
import { adminPageAt } from '@/lib/admin/pages'
import { readBotVersions } from '@/lib/admin/read-admin'
import { AREA_PATH } from '@/lib/session/areas'
import { requireAccount, requireAdminPage } from '@/lib/session/guards'
import { timeZoneName } from '@/lib/settings/time-zones'

/** The versions of a bot's settings in the admin area, as its user has them, and who made each that an admin made (I-205). */
export default async function AdminVersionsPage({
  params,
  searchParams
}: {
  params: Promise<{ locale: string; botId: string }>
  searchParams: Promise<{ after?: string }>
}): Promise<JSX.Element> {
  const { locale, botId } = await params
  const { after } = await searchParams
  await requireAdminPage(locale, adminPageAt('/bots'))
  const account = await requireAccount(locale, AREA_PATH.Admin)
  const cursor =
    after !== undefined && /^[1-9]\d{0,9}$/.test(after) && Number(after) <= MAX_VERSION_NUMBER
      ? Number(after)
      : undefined
  const [page, t] = await Promise.all([readBotVersions(botId, cursor), getTranslations('AdminBots')])
  if (page === null) notFound()
  return (
    <div className="mx-auto grid max-w-3xl gap-6">
      <RunsTitle href={`/admin/bots/${botId}`} back={t('backToBot')} title={t('versionsTitle')} />
      <p className="text-sm text-muted-foreground">{t('versionsLead')}</p>
      <VersionList
        inAdminArea
        page={page}
        timeZone={timeZoneName(account.timeZone)}
        versionHref={(version) => `/admin/bots/${botId}/versions/${String(version)}`}
        olderHref={(older) => `/admin/bots/${botId}/versions?after=${String(older)}`}
      />
    </div>
  )
}
