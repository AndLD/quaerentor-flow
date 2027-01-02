import { REPORT_RULES } from '@quaerentor/contracts'
import { getTranslations } from 'next-intl/server'
import { z } from 'zod'
import type { JSX } from 'react'
import { ReportForm } from '@/components/reports/report-form'
import { Link } from '@/i18n/navigation'
import { readBot } from '@/lib/bots/read-bots'
import { reportPageOf } from '@/lib/reports/report-context'
import { readReportAllowance } from '@/lib/reports/read-reports'
import { AREA_PATH, REPORTS_PATH } from '@/lib/session/areas'
import { requireAccount } from '@/lib/session/guards'

const idSchema = z.uuid()
const idOf = (value: string | undefined): string | null => {
  const parsed = idSchema.safeParse(value)
  return parsed.success ? parsed.data : null
}

/** The form "Report a problem" (task 18.2), which the page of a run or a bot opens with the page, the bot and the run already in it. */
export default async function NewReportPage({
  params,
  searchParams
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ from?: string; bot?: string; run?: string }>
}): Promise<JSX.Element> {
  const { locale } = await params
  const { from, bot, run } = await searchParams
  await requireAccount(locale, AREA_PATH.Cabinet)
  const t = await getTranslations('Reports')
  const botId = idOf(bot)
  const [allowance, found] = await Promise.all([readReportAllowance(), botId === null ? null : readBot(botId)])
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <header className="grid gap-2">
        <Link href={REPORTS_PATH} className="tap-line text-sm underline-offset-4 hover:underline">
          {t('backToList')}
        </Link>
        <h1 className="text-2xl font-semibold">{t('report')}</h1>
        <p className="text-muted-foreground">{t('form.lead', { days: REPORT_RULES.answerWorkingDays })}</p>
      </header>
      <ReportForm
        context={{
          page: reportPageOf(from),
          // A bot that is not the person's is not named: the API drops it too
          botId: found === null ? null : botId,
          botName: found?.bot.name ?? null,
          runId: found === null ? null : idOf(run)
        }}
        left={allowance.left}
        pictures={allowance.pictures}
      />
    </div>
  )
}
