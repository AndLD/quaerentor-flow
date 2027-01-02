'use client'

import {
  ASKED_SITE_LANGUAGES,
  type BotLanguage,
  type EmailSending,
  NOTICE_TEXT_MAX,
  type NoticeAudience,
  sendNoticeSchema,
  SITE_LANGUAGES
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { TextAreaField } from '@/components/account/text-area-field'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { DEFAULT_LOCALE, LOCALE_NAMES, LOCALES } from '@/i18n/locales'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { EmailAlsoBox, emailBoxBody, emailBoxReady, initialEmailBox } from './email-also-box'
import { languageTabId, LanguageTabs } from './language-tabs'

const PANEL = 'notice-panel'

type Texts = Readonly<Record<BotLanguage, string>>

const NO_TEXTS: Texts = Object.fromEntries(SITE_LANGUAGES.map((language) => [language, ''])) as Texts

/** The texts to send: Ukrainian and English as typed, and each other language where it holds a text. */
const bodyOf = (id: string, texts: Texts): Record<string, string> => ({
  id,
  ...Object.fromEntries(
    SITE_LANGUAGES.filter(
      (language) => ASKED_SITE_LANGUAGES.some((asked) => asked === language) || texts[language].trim() !== ''
    ).map((language) => [language, texts[language]])
  )
})

type Step =
  | { readonly name: 'write' }
  | { readonly name: 'confirm'; readonly id: string }
  | { readonly name: 'sent'; readonly users: number }

/**
 * A notice to every user: the text in each language (Ukrainian and English asked for, the others optional), then a preview of what each reads and how many it reaches, and only then the send. The page
 * makes the notice's id when it shows the preview, so that a second press of the button, or a second try, reaches no one twice.
 */
export function NoticePanel({
  audience,
  sending = null
}: {
  audience: NoticeAudience
  /** What the box "Also by email" shows (I-253). */
  sending?: EmailSending | null
}): JSX.Element {
  const t = useTranslations('AdminNotices')
  const [api] = useState(() => createApiClient())
  const [texts, setTexts] = useState<Texts>(NO_TEXTS)
  const [active, setActive] = useState<BotLanguage>(DEFAULT_LOCALE)
  const [step, setStep] = useState<Step>({ name: 'write' })
  const [invalid, setInvalid] = useState<readonly string[]>([])
  const [box, setBox] = useState(() => initialEmailBox(sending))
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
            setTexts(NO_TEXTS)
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
        {LOCALES.filter((language) => texts[language].trim() !== '').map((language) => (
          <Preview key={language} language={LOCALE_NAMES[language]} text={texts[language]} />
        ))}
        <EmailAlsoBox sending={sending} box={box} disabled={send.pending} onChange={setBox} />
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={send.pending || !emailBoxReady(sending, box)}
            onClick={() => {
              void send.run({ ...bodyOf(step.id, texts), ...emailBoxBody(sending, box) })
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
    <SettingsCard id="write" title={t('writeTitle')} lead={t('writeLead')}>
      <form
        noValidate
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault()
          const id = crypto.randomUUID()
          const parsed = sendNoticeSchema.safeParse(bodyOf(id, texts))
          setInvalid(parsed.success ? [] : [...new Set(parsed.error.issues.map(({ path }) => String(path[0])))])
          // The tab of the first language whose text is refused, so that the error is on the screen
          const refused = LOCALES.find(
            (language) => !parsed.success && parsed.error.issues.some(({ path }) => path[0] === language)
          )
          if (refused !== undefined) setActive(refused)
          if (parsed.success) setStep({ name: 'confirm', id })
        }}
      >
        <LanguageTabs
          editor={PANEL}
          languages={LOCALES}
          active={active}
          asked={ASKED_SITE_LANGUAGES}
          isEmpty={(language) => texts[language].trim() === ''}
          onSelect={setActive}
        />
        <div id={PANEL} role="tabpanel" aria-labelledby={languageTabId(PANEL, active)}>
          <TextAreaField
            key={active}
            name={active}
            label={t('field', { language: LOCALE_NAMES[active] })}
            hint={t(ASKED_SITE_LANGUAGES.some((asked) => asked === active) ? 'hint' : 'optionalHint', {
              largest: NOTICE_TEXT_MAX
            })}
            value={texts[active]}
            error={invalid.includes(active) ? t('error', { largest: NOTICE_TEXT_MAX }) : undefined}
            onChange={(event) => {
              setTexts({ ...texts, [active]: event.target.value })
            }}
          />
        </div>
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
