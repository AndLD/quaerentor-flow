'use client'

import {
  INCIDENT_SEVERITY,
  INCIDENT_STATUS,
  REPORT_KIND,
  REPORT_STATUS,
  type SupportIncidentList,
  type SupportReportList,
  supportIncidentFilterSchema,
  supportReportFilterSchema
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { SelectField } from '@/components/account/select-field'
import { SubmitButton } from '@/components/account/submit-button'
import { ReportStatus } from '@/components/reports/report-status'
import { SettingsCard } from '@/components/settings/settings-card'
import { Link } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { useZonedTime } from '@/lib/time/use-zoned-time'
import { SeverityBadge } from './severity-badge'

/** A value of a filter that is none: the select's first option, which leaves the field out of the body. */
const ANY = ''

/** The board of support (task 18.4): the reports and the incidents, each with its filter; each row leads to its own page. */
export function SupportBoardPanel({
  reports: firstReports,
  incidents: firstIncidents,
  timeZone
}: {
  reports: SupportReportList
  incidents: SupportIncidentList
  timeZone: string
}): JSX.Element {
  const t = useTranslations('AdminSupport')
  const reportKinds = useTranslations('Reports')
  const { time } = useZonedTime(timeZone)
  const [api] = useState(() => createApiClient())
  const [reports, setReports] = useState(firstReports)
  const [incidents, setIncidents] = useState(firstIncidents)
  const [reportStatus, setReportStatus] = useState(ANY)
  const [reportKind, setReportKind] = useState(ANY)
  const [incidentStatus, setIncidentStatus] = useState(ANY)
  const [severity, setSeverity] = useState(ANY)
  const reportForm = useApiForm({
    schema: supportReportFilterSchema,
    send: (body) => api.POST('/admin/support/reports/search', { body }),
    onSuccess: (_body, answer) => {
      setReports(answer)
    }
  })
  const incidentForm = useApiForm({
    schema: supportIncidentFilterSchema,
    send: (body) => api.POST('/admin/support/incidents/search', { body }),
    onSuccess: (_body, answer) => {
      setIncidents(answer)
    }
  })
  return (
    <div className="grid gap-6">
      <SettingsCard id="reports" title={t('reports.title')} lead={t('reports.lead')}>
        <form
          noValidate
          role="search"
          className="grid gap-3 sm:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault()
            void reportForm.run({
              ...(reportStatus !== ANY && { status: reportStatus }),
              ...(reportKind !== ANY && { kind: reportKind })
            })
          }}
        >
          <SelectField
            name="report-status"
            label={t('statusLabel')}
            value={reportStatus}
            onChange={(event) => {
              setReportStatus(event.target.value)
            }}
          >
            <option value={ANY}>{t('anyStatus')}</option>
            {Object.values(REPORT_STATUS).map((status) => (
              <option key={status} value={status}>
                {reportKinds(`status.${status}`)}
              </option>
            ))}
          </SelectField>
          <SelectField
            name="report-kind"
            label={t('kindLabel')}
            value={reportKind}
            onChange={(event) => {
              setReportKind(event.target.value)
            }}
          >
            <option value={ANY}>{t('anyKind')}</option>
            {Object.values(REPORT_KIND).map((kind) => (
              <option key={kind} value={kind}>
                {reportKinds(`kind.${kind}`)}
              </option>
            ))}
          </SelectField>
          <div className="sm:col-span-2">
            <SubmitButton pending={reportForm.pending} label={t('filter')} pendingLabel={t('filtering')} />
          </div>
        </form>
        <FormFailure failure={reportForm.failure} />
        {reports.reports.length === 0 ? (
          <p data-testid="reports-none" className="text-sm text-muted-foreground">
            {t('reports.none')}
          </p>
        ) : (
          <ul data-testid="reports-list" className="grid gap-2">
            {reports.reports.map((report) => (
              <li key={report.id} className="min-w-0 rounded-md border p-3">
                <Link
                  href={`/admin/support/reports/${report.id}`}
                  className="tap-line grid gap-1 underline-offset-4 hover:underline"
                >
                  <span className="font-medium wrap-anywhere">{report.title}</span>
                  <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <ReportStatus status={report.status} />
                    <span>{reportKinds(`kind.${report.kind}`)}</span>
                    <span className="wrap-anywhere">{report.account.email ?? report.account.id}</span>
                    <span>
                      {t(report.lastAuthor === 'user' ? 'reports.userWroteLast' : 'reports.supportWroteLast')}
                    </span>
                    <time dateTime={report.updatedAt}>{time(report.updatedAt)}</time>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </SettingsCard>
      <SettingsCard id="incidents" title={t('incidents.title')} lead={t('incidents.lead')}>
        <form
          noValidate
          role="search"
          className="grid gap-3 sm:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault()
            void incidentForm.run({
              ...(incidentStatus !== ANY && { status: incidentStatus }),
              ...(severity !== ANY && { severity })
            })
          }}
        >
          <SelectField
            name="incident-status"
            label={t('statusLabel')}
            value={incidentStatus}
            onChange={(event) => {
              setIncidentStatus(event.target.value)
            }}
          >
            <option value={ANY}>{t('anyStatus')}</option>
            {Object.values(INCIDENT_STATUS).map((status) => (
              <option key={status} value={status}>
                {t(`incidentStatus.${status}`)}
              </option>
            ))}
          </SelectField>
          <SelectField
            name="incident-severity"
            label={t('severityLabel')}
            value={severity}
            onChange={(event) => {
              setSeverity(event.target.value)
            }}
          >
            <option value={ANY}>{t('anySeverity')}</option>
            {Object.values(INCIDENT_SEVERITY).map((each) => (
              <option key={each} value={each}>
                {t(`severity.${each}`)}
              </option>
            ))}
          </SelectField>
          <div className="sm:col-span-2">
            <SubmitButton pending={incidentForm.pending} label={t('filter')} pendingLabel={t('filtering')} />
          </div>
        </form>
        <FormFailure failure={incidentForm.failure} />
        {incidents.incidents.length === 0 ? (
          <p data-testid="incidents-none" className="text-sm text-muted-foreground">
            {t('incidents.none')}
          </p>
        ) : (
          <ul data-testid="incidents-list" className="grid gap-2">
            {incidents.incidents.map((incident) => (
              <li key={incident.id} className="min-w-0 rounded-md border p-3">
                <Link
                  href={`/admin/support/incidents/${incident.id}`}
                  className="tap-line grid gap-1 underline-offset-4 hover:underline"
                >
                  <span className="font-medium wrap-anywhere">
                    {t(`source.${incident.source}`)} · {incident.kind}
                  </span>
                  <span className="text-xs text-muted-foreground wrap-anywhere">{incident.place}</span>
                  <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <SeverityBadge severity={incident.severity} />
                    <span>{t(`incidentStatus.${incident.status}`)}</span>
                    <span>
                      {t('incidents.counts', { count: incident.count, users: incident.users, bots: incident.bots })}
                    </span>
                    <time dateTime={incident.lastAt}>{time(incident.lastAt)}</time>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </SettingsCard>
    </div>
  )
}
