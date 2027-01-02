'use client'

import { createReportSchema, looksLikeSecret, REPORT_KIND, REPORT_RULES, REPORT_TEXT_MAX } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState, useSyncExternalStore } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { SelectField } from '@/components/account/select-field'
import { SubmitButton } from '@/components/account/submit-button'
import { TextAreaField } from '@/components/account/text-area-field'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { browserOf } from '@/lib/reports/report-context'
import { PicturePicker } from './picture-picker'

/** What goes with a report, which the person sees before they send it. */
export interface ReportFormContext {
  readonly page: string
  readonly botId: string | null
  /** The name of the bot, for the list; the bot's own id is what is sent. */
  readonly botName: string | null
  readonly runId: string | null
}

/** The form "Report a problem": the kind, the words, up to three pictures, and the list of what goes with them. */
export function ReportForm({
  context,
  left,
  pictures: picturesKept
}: {
  context: ReportFormContext
  /** The new reports the person has left today. */
  left: number
  /** Whether the service keeps pictures. */
  pictures: boolean
}): JSX.Element {
  const t = useTranslations('Reports')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const [kind, setKind] = useState<string>(REPORT_KIND.Problem)
  const [text, setText] = useState('')
  const [pictures, setPictures] = useState<string[]>([])
  const [warned, setWarned] = useState(false)
  // A picture that is being drawn is not yet in the form: it is sent when it is
  const [reading, setReading] = useState(false)
  // The browser is the person's own, known once the page is in it
  const browser = useSyncExternalStore(
    () => () => undefined,
    () => browserOf(navigator.userAgent),
    () => ''
  )

  const form = useApiForm({
    schema: createReportSchema,
    send: (body) => api.POST('/support/reports', { body }),
    onSuccess: (_body, report) => {
      router.push(`/app/reports/${report.id}`)
    }
  })
  const secret = looksLikeSecret(text)

  return (
    <form
      noValidate
      className="grid gap-5"
      onSubmit={(event) => {
        event.preventDefault()
        setWarned(secret)
        if (secret || reading) return
        void form.run({
          kind,
          text,
          pictures,
          context: { page: context.page, browser, botId: context.botId, runId: context.runId }
        })
      }}
    >
      <SelectField
        name="kind"
        label={t('form.kind')}
        value={kind}
        onChange={(event) => {
          setKind(event.target.value)
        }}
      >
        {Object.values(REPORT_KIND).map((each) => (
          <option key={each} value={each}>
            {t(`kind.${each}`)}
          </option>
        ))}
      </SelectField>
      <TextAreaField
        name="text"
        label={t('form.text')}
        hint={t('form.textHint', { days: REPORT_RULES.answerWorkingDays })}
        error={form.invalid.includes('text') ? t('form.textError', { max: REPORT_TEXT_MAX }) : undefined}
        caution={secret ? t('form.secret') : undefined}
        rows={7}
        maxLength={REPORT_TEXT_MAX}
        value={text}
        onChange={(event) => {
          setText(event.target.value)
          setWarned(false)
        }}
      />
      {picturesKept ? (
        <PicturePicker pictures={pictures} disabled={form.pending} onChange={setPictures} onReading={setReading} />
      ) : (
        <p className="text-sm text-muted-foreground">{t('picture.unavailable')}</p>
      )}
      <section aria-labelledby="report-context" className="grid gap-2 rounded-md border p-3 text-sm">
        <h2 id="report-context" className="font-medium">
          {t('context.title')}
        </h2>
        <p className="text-muted-foreground">{t('context.lead')}</p>
        <dl className="grid gap-1">
          <ContextRow label={t('context.page')} value={context.page} />
          {context.botId !== null && <ContextRow label={t('context.bot')} value={context.botName ?? context.botId} />}
          {context.runId !== null && <ContextRow label={t('context.run')} value={context.runId} />}
          {browser !== '' && <ContextRow label={t('context.browser')} value={browser} />}
        </dl>
      </section>
      <div className="grid gap-2">
        {warned && (
          <p role="alert" className="text-sm text-destructive">
            {t('form.secretRefused')}
          </p>
        )}
        {left === 0 && (
          <p role="status" className="text-sm text-destructive">
            {t('form.used', { count: REPORT_RULES.reportsPerDay })}
          </p>
        )}
        <SubmitButton pending={form.pending || reading} label={t('form.send')} pendingLabel={t('form.sending')} />
        {left > 0 && left < REPORT_RULES.reportsPerDay && (
          <p className="text-sm text-muted-foreground">{t('form.left', { count: left })}</p>
        )}
        <FormFailure failure={form.failure} />
      </div>
    </form>
  )
}

function ContextRow({ label, value }: { label: string; value: string }): JSX.Element {
  return (
    <div className="flex flex-wrap gap-x-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd data-selectable className="min-w-0 wrap-anywhere">
        {value}
      </dd>
    </div>
  )
}
