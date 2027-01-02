'use client'

import {
  answerReportSchema,
  looksLikeSecret,
  REPORT_STATUS,
  REPORT_TEXT_MAX,
  setReportStatusSchema,
  type SupportReport
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { SelectField } from '@/components/account/select-field'
import { SubmitButton } from '@/components/account/submit-button'
import { TextAreaField } from '@/components/account/text-area-field'
import { ReportConversation } from '@/components/reports/report-conversation'
import { ReportStatus } from '@/components/reports/report-status'
import { SettingsCard } from '@/components/settings/settings-card'
import { Link } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { useZonedTime } from '@/lib/time/use-zoned-time'

/**
 * One report for the admins (task 18.4): the account that sent it, what went with it, the conversation, the status and the answer. The answer is the service's
 * support's, so no admin is named to the user; a text that looks like a key or a token is not sent. `canManage` is `support.manage`: without it the page reads only.
 */
export function SupportReportPanel({
  report: first,
  canManage,
  timeZone
}: {
  report: SupportReport
  canManage: boolean
  timeZone: string
}): JSX.Element {
  const t = useTranslations('AdminSupport')
  const reports = useTranslations('Reports')
  const { time } = useZonedTime(timeZone)
  const [api] = useState(() => createApiClient())
  const [report, setReport] = useState(first)
  const [status, setStatus] = useState<string>(first.status)
  const [text, setText] = useState('')
  const [warned, setWarned] = useState(false)
  // The status to set with the answer: none leaves it as it is
  const [alsoStatus, setAlsoStatus] = useState('')
  const reportId = report.id
  const statusForm = useApiForm({
    schema: setReportStatusSchema,
    send: (body) => api.PUT('/admin/support/reports/{reportId}/status', { params: { path: { reportId } }, body }),
    onSuccess: (_body, answer) => {
      setReport(answer)
    }
  })
  const answerForm = useApiForm({
    schema: answerReportSchema,
    send: (body) => api.POST('/admin/support/reports/{reportId}/messages', { params: { path: { reportId } }, body }),
    onSuccess: (_body, answer) => {
      setReport(answer)
      setStatus(answer.status)
      setText('')
      setAlsoStatus('')
    }
  })
  const secret = looksLikeSecret(text)
  return (
    <div className="grid gap-6">
      <SettingsCard title={report.title} selectable>
        <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <ReportStatus status={report.status} />
          <span>{reports(`kind.${report.kind}`)}</span>
          <time dateTime={report.createdAt}>{time(report.createdAt)}</time>
          {report.closedAt !== null && <span>{t('report.closedAt', { when: time(report.closedAt) })}</span>}
        </p>
        <dl className="grid gap-2 text-sm sm:grid-cols-[auto_1fr] sm:gap-x-4">
          <dt className="text-muted-foreground">{t('report.account')}</dt>
          <dd data-selectable className="wrap-anywhere">
            <Link
              href={`/admin/users/${report.account.id}`}
              className="tap-line underline underline-offset-4"
              data-testid="report-account"
            >
              {report.account.email ?? report.account.id}
            </Link>
            {report.account.name !== null && ` (${report.account.name})`}
          </dd>
          <dt className="text-muted-foreground">{reports('context.page')}</dt>
          <dd data-selectable className="wrap-anywhere">
            {report.page}
          </dd>
          <dt className="text-muted-foreground">{reports('context.browser')}</dt>
          <dd data-selectable className="wrap-anywhere">
            {report.browser}
          </dd>
          {report.bot !== null && (
            <>
              <dt className="text-muted-foreground">{reports('context.bot')}</dt>
              <dd className="wrap-anywhere">
                <Link href={`/admin/bots/${report.bot.id}`} className="tap-line underline underline-offset-4">
                  {report.bot.name}
                </Link>
              </dd>
            </>
          )}
          {report.runId !== null && (
            <>
              <dt className="text-muted-foreground">{reports('context.run')}</dt>
              <dd data-selectable className="wrap-anywhere">
                {report.runId}
              </dd>
            </>
          )}
        </dl>
      </SettingsCard>
      <SettingsCard title={t('report.conversation')}>
        <ReportConversation
          messages={report.messages}
          timeZone={timeZone}
          authors={{ user: t('report.author.user'), admin: t('report.author.admin') }}
        />
      </SettingsCard>
      {canManage && (
        <>
          <SettingsCard title={t('report.statusTitle')} lead={t('report.statusLead')}>
            <form
              noValidate
              className="grid gap-3"
              onSubmit={(event) => {
                event.preventDefault()
                void statusForm.run({ status })
              }}
            >
              <SelectField
                name="status"
                label={t('statusLabel')}
                value={status}
                onChange={(event) => {
                  setStatus(event.target.value)
                }}
              >
                {Object.values(REPORT_STATUS).map((each) => (
                  <option key={each} value={each}>
                    {reports(`status.${each}`)}
                  </option>
                ))}
              </SelectField>
              <SubmitButton
                pending={statusForm.pending}
                label={t('report.statusSave')}
                pendingLabel={t('report.statusSaving')}
              />
              <FormFailure failure={statusForm.failure} />
            </form>
          </SettingsCard>
          <SettingsCard title={t('report.answerTitle')} lead={t('report.answerLead')}>
            <form
              noValidate
              className="grid gap-3"
              onSubmit={(event) => {
                event.preventDefault()
                setWarned(secret)
                if (!secret) void answerForm.run({ text, ...(alsoStatus !== '' && { status: alsoStatus }) })
              }}
            >
              <TextAreaField
                name="text"
                label={t('report.answerLabel')}
                error={
                  answerForm.invalid.includes('text') ? t('report.answerError', { max: REPORT_TEXT_MAX }) : undefined
                }
                caution={secret ? reports('form.secret') : undefined}
                rows={5}
                maxLength={REPORT_TEXT_MAX}
                value={text}
                onChange={(event) => {
                  setText(event.target.value)
                  setWarned(false)
                }}
              />
              <SelectField
                name="also-status"
                label={t('report.alsoStatus')}
                value={alsoStatus}
                onChange={(event) => {
                  setAlsoStatus(event.target.value)
                }}
              >
                <option value="">{t('report.keepStatus')}</option>
                {Object.values(REPORT_STATUS).map((each) => (
                  <option key={each} value={each}>
                    {reports(`status.${each}`)}
                  </option>
                ))}
              </SelectField>
              {warned && (
                <p role="alert" className="text-sm text-destructive">
                  {reports('form.secretRefused')}
                </p>
              )}
              <SubmitButton
                pending={answerForm.pending}
                label={t('report.answerSend')}
                pendingLabel={t('report.answerSending')}
              />
              <FormFailure failure={answerForm.failure} />
            </form>
          </SettingsCard>
        </>
      )}
    </div>
  )
}
