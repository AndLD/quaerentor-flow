import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Link } from '@/i18n/navigation'
import { REPORTS_PATH } from '@/lib/session/areas'

/** "Report a problem" on the page of a bot or of a run: it opens the form with the page, the bot and the run already in it (task 18.2). */
export function ReportProblemLink({
  page,
  botId,
  runId
}: {
  /** The path of the page it stands on, with no language. */
  page: string
  botId: string
  runId?: string
}): JSX.Element {
  const t = useTranslations('Reports')
  const query = new URLSearchParams({ from: page, bot: botId, ...(runId !== undefined && { run: runId }) })
  return (
    <Link
      href={`${REPORTS_PATH}/new?${query.toString()}`}
      className="tap-line w-fit text-sm underline underline-offset-4"
    >
      {t(runId === undefined ? 'link.bot' : 'link.run')}
    </Link>
  )
}
