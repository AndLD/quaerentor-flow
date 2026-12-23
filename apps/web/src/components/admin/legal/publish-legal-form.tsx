'use client'

import {
  LEGAL_SCHEDULE_DAYS,
  type LegalDocument,
  type LegalTexts,
  LONGEST_LEGAL_SUMMARY,
  publishLegalSchema
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { ConfirmedAction } from '@/components/admin/confirmed-action'
import { TextAreaField } from '@/components/account/text-area-field'
import { TextField } from '@/components/account/text-field'
import { Button } from '@/components/ui/button'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { bodyToMarkup, markupToBody } from '@/lib/legal/legal-markup'

const LANGUAGES = ['uk', 'en'] as const

interface Draft {
  title: string
  lead: string
  body: string
}

const draftOf = (text: LegalTexts['uk'] | undefined): Draft => ({
  title: text?.title ?? '',
  lead: text?.lead ?? '',
  body: text === undefined ? '' : bodyToMarkup(text.sections)
})

/** The moment a `datetime-local` field holds, as the API takes it; none when the field is empty. */
const instantOf = (local: string): string | undefined => (local === '' ? undefined : new Date(local).toISOString())

/**
 * The editor of a new version of a page (task 14.11): it starts from the text in force in both languages, asks for the summary of what
 * changed and, when it is to wait, the time it takes effect; the publication is confirmed, since it asks every user to accept it.
 */
export function PublishLegalForm({
  document,
  start,
  accepted,
  activeUsers
}: {
  document: LegalDocument
  start: LegalTexts | undefined
  accepted: boolean
  activeUsers: number
}): JSX.Element {
  const t = useTranslations('AdminLegal.editor')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const [open, setOpen] = useState(false)
  const [drafts, setDrafts] = useState<Record<(typeof LANGUAGES)[number], Draft>>({
    uk: draftOf(start?.uk),
    en: draftOf(start?.en)
  })
  const [summary, setSummary] = useState({ uk: '', en: '' })
  const [at, setAt] = useState('')
  const [published, setPublished] = useState<string | null>(null)
  const [unreadable, setUnreadable] = useState(false)
  const form = useApiForm({
    schema: publishLegalSchema,
    send: (body) => api.POST('/admin/legal/{document}', { params: { path: { document } }, body }),
    onSuccess: (_body, answer) => {
      setPublished((answer as { version: string }).version)
      setOpen(false)
      router.refresh()
    }
  })
  const change = (language: (typeof LANGUAGES)[number], field: keyof Draft, value: string): void => {
    setPublished(null)
    setDrafts({ ...drafts, [language]: { ...drafts[language], [field]: value } })
  }
  const publish = (): void => {
    const sections = { uk: markupToBody(drafts.uk.body), en: markupToBody(drafts.en.body) }
    setUnreadable(sections.uk === null || sections.en === null)
    if (sections.uk === null || sections.en === null) return
    const effectiveAt = instantOf(at)
    void form.run({
      texts: {
        uk: { title: drafts.uk.title, lead: drafts.uk.lead, sections: sections.uk },
        en: { title: drafts.en.title, lead: drafts.en.lead, sections: sections.en }
      },
      summary,
      ...(effectiveAt !== undefined && { effectiveAt })
    })
  }
  if (!open) {
    return (
      <div className="grid gap-2">
        <Button
          variant="outline"
          className="w-fit"
          onClick={() => {
            setOpen(true)
          }}
        >
          {t('open')}
        </Button>
        {published !== null && <p role="status">{t('published', { version: published })}</p>}
      </div>
    )
  }
  return (
    <form
      noValidate
      aria-label={t('title')}
      className="grid gap-4 rounded-xl border bg-card p-4"
      onSubmit={(event) => {
        event.preventDefault()
      }}
    >
      <h3 className="text-base font-semibold">{t('title')}</h3>
      <p className="text-sm text-muted-foreground">{t('lead')}</p>
      {LANGUAGES.map((language) => (
        <fieldset key={language} className="grid gap-3">
          <legend className="text-sm font-semibold">{t(`language.${language}`)}</legend>
          <TextField
            name={`${language}-title`}
            label={t('textTitle')}
            value={drafts[language].title}
            onChange={(event) => {
              change(language, 'title', event.target.value)
            }}
          />
          <TextAreaField
            name={`${language}-lead`}
            label={t('textLead')}
            rows={3}
            value={drafts[language].lead}
            onChange={(event) => {
              change(language, 'lead', event.target.value)
            }}
          />
          <TextAreaField
            name={`${language}-body`}
            label={t('textBody')}
            hint={t('textBodyHint')}
            rows={14}
            className="font-mono text-sm"
            value={drafts[language].body}
            onChange={(event) => {
              change(language, 'body', event.target.value)
            }}
          />
          <TextField
            name={`${language}-summary`}
            label={t('summary', { language: t(`language.${language}`) })}
            hint={t('summaryHint', { most: LONGEST_LEGAL_SUMMARY })}
            maxLength={LONGEST_LEGAL_SUMMARY}
            value={summary[language]}
            onChange={(event) => {
              setSummary({ ...summary, [language]: event.target.value })
            }}
          />
        </fieldset>
      ))}
      <TextField
        name="effective-at"
        type="datetime-local"
        label={t('effectiveAt')}
        hint={t('effectiveAtHint', { days: LEGAL_SCHEDULE_DAYS })}
        value={at}
        onChange={(event) => {
          setAt(event.target.value)
        }}
      />
      {unreadable && (
        <p role="alert" className="text-sm text-destructive">
          {t('unreadable')}
        </p>
      )}
      {form.invalid.length > 0 && !unreadable && (
        <p role="alert" className="text-sm text-destructive">
          {t('invalid')}
        </p>
      )}
      <ConfirmedAction
        label={t('publish')}
        question={t(accepted ? 'confirmAccepted' : 'confirmTold', { users: activeUsers })}
        confirmLabel={t('publishNow')}
        pending={form.pending}
        failure={form.failure}
        onConfirm={publish}
      />
      <Button
        variant="ghost"
        type="button"
        className="w-fit"
        onClick={() => {
          setOpen(false)
        }}
      >
        {t('close')}
      </Button>
    </form>
  )
}
