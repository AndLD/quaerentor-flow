'use client'

import { createReportMessageSchema, looksLikeSecret, REPORT_TEXT_MAX } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { SubmitButton } from '@/components/account/submit-button'
import { TextAreaField } from '@/components/account/text-area-field'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { PicturePicker } from './picture-picker'

/** One more message to a report; for a closed one, the same form opens it again, as long as its days last. */
export function ReplyForm({
  reportId,
  reopens,
  pictures: picturesKept
}: {
  reportId: string
  /** Whether the message opens a closed report again. */
  reopens: boolean
  /** Whether the service keeps pictures. */
  pictures: boolean
}): JSX.Element {
  const t = useTranslations('Reports')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const [text, setText] = useState('')
  const [pictures, setPictures] = useState<string[]>([])
  const [warned, setWarned] = useState(false)
  // A picture that is being drawn is not yet in the form: it is sent when it is
  const [reading, setReading] = useState(false)

  const form = useApiForm({
    schema: createReportMessageSchema,
    send: (body) => api.POST('/support/reports/{reportId}/messages', { params: { path: { reportId } }, body }),
    onSuccess: () => {
      setText('')
      setPictures([])
      router.refresh()
    }
  })
  const secret = looksLikeSecret(text)

  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        setWarned(secret)
        if (!secret && !reading) void form.run({ text, pictures })
      }}
    >
      <TextAreaField
        name="text"
        label={t(reopens ? 'reply.reopenLabel' : 'reply.label')}
        hint={reopens ? t('reply.reopenHint') : undefined}
        error={form.invalid.includes('text') ? t('form.textError', { max: REPORT_TEXT_MAX }) : undefined}
        caution={secret ? t('form.secret') : undefined}
        rows={4}
        maxLength={REPORT_TEXT_MAX}
        value={text}
        onChange={(event) => {
          setText(event.target.value)
          setWarned(false)
        }}
      />
      {picturesKept && (
        <PicturePicker pictures={pictures} disabled={form.pending} onChange={setPictures} onReading={setReading} />
      )}
      {warned && (
        <p role="alert" className="text-sm text-destructive">
          {t('form.secretRefused')}
        </p>
      )}
      <SubmitButton
        pending={form.pending || reading}
        label={t(reopens ? 'reply.reopen' : 'reply.send')}
        pendingLabel={t('form.sending')}
      />
      <FormFailure failure={form.failure} />
    </form>
  )
}
