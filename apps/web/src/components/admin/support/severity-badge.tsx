import { INCIDENT_SEVERITY, type IncidentSeverity } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'

/** The colour of a severity, with its word beside it, so that the colour alone says nothing. */
const STYLE = {
  [INCIDENT_SEVERITY.Critical]: 'bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200',
  [INCIDENT_SEVERITY.High]: 'bg-orange-100 text-orange-900 dark:bg-orange-950 dark:text-orange-200',
  [INCIDENT_SEVERITY.Medium]: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
  [INCIDENT_SEVERITY.Low]: 'bg-blue-100 text-blue-900 dark:bg-blue-950 dark:text-blue-200'
} as const satisfies Record<IncidentSeverity, string>

/** The severity of an incident in words and a colour. */
export function SeverityBadge({ severity }: { severity: IncidentSeverity }): JSX.Element {
  const t = useTranslations('AdminSupport')
  return <span className={`rounded px-1.5 py-0.5 font-medium ${STYLE[severity]}`}>{t(`severity.${severity}`)}</span>
}
