import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { ReportsList } from '@/components/reports/reports-list'
import { Button } from '@/components/ui/button'
import { Link } from '@/i18n/navigation'
import { readSupportAddress } from '@/lib/legal/read-legal'
import { readReports } from '@/lib/reports/read-reports'
import { AREA_PATH, REPORTS_PATH } from '@/lib/session/areas'
import { requireAccount } from '@/lib/session/guards'
import { timeZoneName } from '@/lib/settings/time-zones'

/** The title of the page with the way back: an async page cannot use `useTranslations`. */
function ReportsTitle({ support }: { support: string | null }): JSX.Element {
  const t = useTranslations('Reports')
  return (
    <header className="grid gap-2">
      <Link href={AREA_PATH.Cabinet} className="tap-line text-sm underline-offset-4 hover:underline">
        {t('back')}
      </Link>
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="text-muted-foreground">{t('lead')}</p>
      {support !== null && (
        <p className="text-sm text-muted-foreground">
          {t.rich('byEmail', {
            address: () => (
              <a href={`mailto:${support}`} data-selectable className="underline underline-offset-4">
                {support}
              </a>
            )
          })}
        </p>
      )}
      <Button asChild className="mt-1">
        <Link href={`${REPORTS_PATH}/new`}>{t('report')}</Link>
      </Button>
    </header>
  )
}

/** The user's own reports to the support, with how each stands (task 18.2). */
export default async function ReportsPage({ params }: { params: Promise<{ locale: string }> }): Promise<JSX.Element> {
  const { locale } = await params
  const account = await requireAccount(locale, AREA_PATH.Cabinet)
  const [reports, support] = await Promise.all([readReports(), readSupportAddress()])
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <ReportsTitle support={support} />
      <ReportsList reports={reports} timeZone={timeZoneName(account.timeZone)} />
    </div>
  )
}
