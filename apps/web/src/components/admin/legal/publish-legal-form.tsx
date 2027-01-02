'use client'

import {
  ASKED_SITE_LANGUAGES,
  type BotLanguage,
  type EmailSending,
  LEGAL_SCHEDULE_DAYS,
  type LegalDocument,
  type LegalTexts,
  LONGEST_LEGAL_SUMMARY,
  publishLegalSchema,
  SITE_LANGUAGES
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { ConfirmedAction } from '@/components/admin/confirmed-action'
import { EmailAlsoBox, emailBoxBody, emailBoxReady, initialEmailBox } from '@/components/admin/email-also-box'
import { TextAreaField } from '@/components/account/text-area-field'
import { TextField } from '@/components/account/text-field'
import { Button } from '@/components/ui/button'
import { DEFAULT_LOCALE, LOCALE_NAMES, LOCALES } from '@/i18n/locales'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { bodyToMarkup, markupToBody } from '@/lib/legal/legal-markup'
import { languageTabId, LanguageTabs } from '../language-tabs'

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

/** Whether a draft holds nothing: a language that is not asked for and holds nothing is left out of the version. */
const isBlank = ({ title, lead, body }: Draft): boolean => [title, lead, body].every((part) => part.trim() === '')

type Drafts = Readonly<Record<BotLanguage, Draft>>
type Summaries = Readonly<Record<BotLanguage, string>>

const isAsked = (language: BotLanguage): boolean => ASKED_SITE_LANGUAGES.some((asked) => asked === language)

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
  activeUsers,
  sending = null
}: {
  document: LegalDocument
  start: LegalTexts | undefined
  accepted: boolean
  activeUsers: number
  /** What the box "Also by email" shows (I-253). */
  sending?: EmailSending | null
}): JSX.Element {
  const t = useTranslations('AdminLegal.editor')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const [open, setOpen] = useState(false)
  const [drafts, setDrafts] = useState<Drafts>(
    () => Object.fromEntries(SITE_LANGUAGES.map((language) => [language, draftOf(start?.[language])])) as Drafts
  )
  const [summary, setSummary] = useState<Summaries>(
    () => Object.fromEntries(SITE_LANGUAGES.map((language) => [language, ''])) as Summaries
  )
  const [active, setActive] = useState<BotLanguage>(DEFAULT_LOCALE)
  /** One for each page: the three editors may be open together. */
  const panel = `legal-editor-${document}`
  const [at, setAt] = useState('')
  const [published, setPublished] = useState<string | null>(null)
  const [unreadable, setUnreadable] = useState(false)
  const [box, setBox] = useState(() => initialEmailBox(sending))
  const form = useApiForm({
    schema: publishLegalSchema,
    send: (body) => api.POST('/admin/legal/{document}', { params: { path: { document } }, body }),
    onSuccess: (_body, answer) => {
      setPublished((answer as { version: string }).version)
      setOpen(false)
      router.refresh()
    }
  })
  const change = (language: BotLanguage, field: keyof Draft, value: string): void => {
    setPublished(null)
    setDrafts({ ...drafts, [language]: { ...drafts[language], [field]: value } })
  }
  const publish = (): void => {
    // A language that is not asked for and holds nothing is left out; one that holds something is sent as it is, and read here
    const kept = SITE_LANGUAGES.filter((language) => isAsked(language) || !isBlank(drafts[language]))
    const read = kept.map((language) => [language, markupToBody(drafts[language].body)] as const)
    const unreadableAt = read.find(([, sections]) => sections === null)?.[0]
    setUnreadable(unreadableAt !== undefined)
    if (unreadableAt !== undefined) {
      setActive(unreadableAt)
      return
    }
    const texts = Object.fromEntries(
      read.map(([language, sections]) => [
        language,
        { title: drafts[language].title, lead: drafts[language].lead, sections }
      ])
    )
    const summaries = Object.fromEntries(
      SITE_LANGUAGES.filter((language) => isAsked(language) || summary[language].trim() !== '').map((language) => [
        language,
        summary[language]
      ])
    )
    const effectiveAt = instantOf(at)
    const body = {
      texts,
      summary: summaries,
      ...(effectiveAt !== undefined && { effectiveAt }),
      ...emailBoxBody(sending, box)
    }
    // The tab of the first language whose text or summary the schema refuses, so that the field is on the screen
    const refused = publishLegalSchema.safeParse(body)
    const refusedAt = refused.success
      ? undefined
      : refused.error.issues
          .map(({ path }) => path[1])
          .find((name): name is BotLanguage => SITE_LANGUAGES.some((known) => known === name))
    if (refusedAt !== undefined) setActive(refusedAt)
    void form.run(body)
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
      <LanguageTabs
        editor={panel}
        languages={LOCALES}
        active={active}
        asked={ASKED_SITE_LANGUAGES}
        isEmpty={(language) => isBlank(drafts[language]) && summary[language].trim() === ''}
        onSelect={setActive}
      />
      <div id={panel} role="tabpanel" aria-labelledby={languageTabId(panel, active)}>
        <fieldset key={active} className="grid gap-3">
          <legend className="text-sm font-semibold">{LOCALE_NAMES[active]}</legend>
          {!isAsked(active) && <p className="text-sm text-muted-foreground">{t('optionalLanguage')}</p>}
          <TextField
            name={`${active}-title`}
            label={t('textTitle')}
            value={drafts[active].title}
            onChange={(event) => {
              change(active, 'title', event.target.value)
            }}
          />
          <TextAreaField
            name={`${active}-lead`}
            label={t('textLead')}
            rows={3}
            value={drafts[active].lead}
            onChange={(event) => {
              change(active, 'lead', event.target.value)
            }}
          />
          <TextAreaField
            name={`${active}-body`}
            label={t('textBody')}
            hint={t('textBodyHint')}
            rows={14}
            className="font-mono text-sm"
            value={drafts[active].body}
            onChange={(event) => {
              change(active, 'body', event.target.value)
            }}
          />
          <TextField
            name={`${active}-summary`}
            label={t('summary', { language: LOCALE_NAMES[active] })}
            hint={t('summaryHint', { most: LONGEST_LEGAL_SUMMARY })}
            maxLength={LONGEST_LEGAL_SUMMARY}
            value={summary[active]}
            onChange={(event) => {
              setSummary({ ...summary, [active]: event.target.value })
            }}
          />
        </fieldset>
      </div>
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
      <EmailAlsoBox sending={sending} box={box} disabled={form.pending} onChange={setBox} />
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
        disabled={!emailBoxReady(sending, box)}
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
