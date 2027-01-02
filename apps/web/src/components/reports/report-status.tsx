import { REPORT_STATUS, type ReportStatus as Status } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { cn } from '@/lib/utils'

/** The status of a report in words; a closed one is set apart from an open one by more than its colour. */
export function ReportStatus({ status }: { status: Status }): JSX.Element {
  const t = useTranslations('Reports')
  const closed = status === REPORT_STATUS.Resolved || status === REPORT_STATUS.WontFix
  return (
    <span
      className={cn(
        'rounded-full border px-2 text-xs font-medium',
        closed ? 'text-muted-foreground' : 'text-foreground'
      )}
    >
      {t(`status.${status}`)}
    </span>
  )
}
