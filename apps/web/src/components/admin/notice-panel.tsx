'use client'

import { NOTICE_TEXT_MAX, type NoticeAudience, sendNoticeSchema } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { TextAreaField } from '@/components/account/text-area-field'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'

type Step =
  | { readonly name: 'write' }
  | { readonly name: 'confirm'; readonly id: string }
  | { readonly name: 'sent'; readonly users: number }

/**
 * A notice to every user: the text in both languages, then a preview of what each reads and how many it reaches, and only then the send. The page
 * makes the notice's id when it shows the preview, so that a second press of the button, or a second try, reaches no one twice.
 */
export function NoticePanel({ audience }: { audience: NoticeAudience }): JSX.Element {
  const t = useTranslations('AdminNotices')
  const [api] = useState(() => createApiClient())
  const [uk, setUk] = useState('')
  const [en, setEn] = useState('')
  const [ru, setRu] = useState('')
  const [step, setStep] = useState<Step>({ name: 'write' })
  const [invalid, setInvalid] = useState<readonly string[]>([])
  const send = useApiForm({
    schema: sendNoticeSchema,
    send: (body) => api.POST('/admin/notices', { body }),
    onSuccess: (_body, { users }) => {
      setStep({ name: 'sent', users })
    }
  })

  if (step.name === 'sent') {
    return (
      <SettingsCard title={t('sentTitle')}>
        <p role="status">{t('sent', { count: step.users })}</p>
        <Button
          variant="outline"
          onClick={() => {
            setUk('')
            setEn('')
            setRu('')
            setStep({ name: 'write' })
          }}
        >
          {t('another')}
        </Button>
      </SettingsCard>
    )
  }
  if (step.name === 'confirm') {
    return (
      <SettingsCard title={t('previewTitle')} lead={t('previewLead', { count: audience.users })}>
        <Preview language={t('uk')} text={uk} />
        <Preview language={t('en')} text={en} />
        <Preview language={t('ru')} text={ru.trim() === '' ? uk : ru} />
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={send.pending}
            onClick={() => {
              void send.run({ id: step.id, uk, en, ...(ru.trim() !== '' && { ru }) })
            }}
          >
            <PendingLabel
              pending={send.pending}
              label={t('send', { count: audience.users })}
              pendingLabel={t('sending')}
            />
          </Button>
          <Button
            variant="outline"
            disabled={send.pending}
            onClick={() => {
              setStep({ name: 'write' })
            }}
          >
            {t('edit')}
          </Button>
        </div>
        <FormFailure failure={send.failure} />
      </SettingsCard>
    )
  }
  return (
    <SettingsCard title={t('writeTitle')} lead={t('writeLead')}>
      <form
        noValidate
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault()
          const id = crypto.randomUUID()
          const parsed = sendNoticeSchema.safeParse({ id, uk, en, ...(ru.trim() !== '' && { ru }) })
          setInvalid(parsed.success ? [] : [...new Set(parsed.error.issues.map(({ path }) => String(path[0])))])
          if (parsed.success) setStep({ name: 'confirm', id })
        }}
      >
        <TextAreaField
          name="uk"
          label={t('uk')}
          hint={t('hint', { largest: NOTICE_TEXT_MAX })}
          value={uk}
          error={invalid.includes('uk') ? t('error', { largest: NOTICE_TEXT_MAX }) : undefined}
          onChange={(event) => {
            setUk(event.target.value)
          }}
        />
        <TextAreaField
          name="en"
          label={t('en')}
          hint={t('hint', { largest: NOTICE_TEXT_MAX })}
          value={en}
          error={invalid.includes('en') ? t('error', { largest: NOTICE_TEXT_MAX }) : undefined}
          onChange={(event) => {
            setEn(event.target.value)
          }}
        />
        <TextAreaField
          name="ru"
          label={t('ru')}
          hint={t('ruHint', { largest: NOTICE_TEXT_MAX })}
          value={ru}
          error={invalid.includes('ru') ? t('error', { largest: NOTICE_TEXT_MAX }) : undefined}
          onChange={(event) => {
            setRu(event.target.value)
          }}
        />
        <Button type="submit" className="w-fit">
          {t('preview')}
        </Button>
      </form>
    </SettingsCard>
  )
}

/** What a person who reads one language is shown. */
function Preview({ language, text }: { language: string; text: string }): JSX.Element {
  return (
    <figure className="grid gap-1 rounded-md border p-3">
      <figcaption className="text-sm font-medium">{language}</figcaption>
      <p data-selectable className="whitespace-pre-line">
        {text.trim()}
      </p>
    </figure>
  )
}
