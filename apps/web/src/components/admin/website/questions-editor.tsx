'use client'

import { LONGEST_SITE_LIST, siteQuestionsSchema, type SiteQuestion } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { SubmitButton } from '@/components/account/submit-button'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { LOCALE_NAMES, LOCALES } from '@/i18n/locales'
import { withoutBlankRussian } from '@/lib/site/in-language'
import { moved } from './move'
import { useSiteSave } from './use-site-save'

const BLANK: SiteQuestion = { question: { uk: '', en: '', ru: '' }, answer: { uk: '', en: '', ru: '' } }

/**
 * The questions and answers of the landing page (task 14.10): the list an admin saved, or while none is saved the shipped one, which the first save
 * turns into the admin's own. Each is in both languages; they are added, removed and moved. "Back to the shipped questions" drops the saved list.
 */
export function QuestionsEditor({
  saved: stored,
  shipped
}: {
  saved: readonly SiteQuestion[] | null
  shipped: readonly SiteQuestion[]
}): JSX.Element {
  const t = useTranslations('AdminWebsite.questions')
  const [list, setList] = useState<readonly SiteQuestion[]>(stored ?? shipped)
  const { form, saved, edited } = useSiteSave(
    siteQuestionsSchema,
    (api, body) => api.PUT('/admin/site-content/questions', { body }),
    ({ entries }) => {
      if (entries === null) setList(shipped)
    }
  )
  const change = (next: readonly SiteQuestion[]): void => {
    edited()
    setList(next)
  }
  return (
    <form
      noValidate
      aria-label={t('title')}
      data-testid="questions"
      className="grid gap-4 rounded-xl border bg-card p-4"
      onSubmit={(event) => {
        event.preventDefault()
        void form.run({
          entries: list.map(({ question, answer }) => ({
            question: withoutBlankRussian(question),
            answer: withoutBlankRussian(answer)
          }))
        })
      }}
    >
      <h2 className="text-lg font-semibold">{t('title')}</h2>
      <p className="text-muted-foreground">{stored === null ? t('leadShipped') : t('lead')}</p>
      {list.map((entry, index) => (
        <fieldset key={index} className="grid gap-2 rounded-lg border p-3">
          <legend className="px-1 text-sm font-medium">{t('number', { number: index + 1 })}</legend>
          {LOCALES.map((locale) => (
            <div key={locale} className="grid gap-2">
              <label className="grid gap-1 text-sm">
                <span>{t('question', { language: LOCALE_NAMES[locale] })}</span>
                <Textarea
                  name={`question-${String(index)}-${locale}`}
                  value={entry.question[locale] ?? ''}
                  onChange={(event) => {
                    change(
                      list.map((other, at) =>
                        at === index
                          ? { ...other, question: { ...other.question, [locale]: event.target.value } }
                          : other
                      )
                    )
                  }}
                />
              </label>
              <label className="grid gap-1 text-sm">
                <span>{t('answer', { language: LOCALE_NAMES[locale] })}</span>
                <Textarea
                  name={`answer-${String(index)}-${locale}`}
                  value={entry.answer[locale] ?? ''}
                  onChange={(event) => {
                    change(
                      list.map((other, at) =>
                        at === index ? { ...other, answer: { ...other.answer, [locale]: event.target.value } } : other
                      )
                    )
                  }}
                />
              </label>
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="ghost"
              disabled={index === 0}
              onClick={() => {
                change(moved(list, index, -1))
              }}
            >
              {t('up', { number: index + 1 })}
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={index === list.length - 1}
              onClick={() => {
                change(moved(list, index, 1))
              }}
            >
              {t('down', { number: index + 1 })}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                change(list.filter((_other, at) => at !== index))
              }}
            >
              {t('remove', { number: index + 1 })}
            </Button>
          </div>
        </fieldset>
      ))}
      {form.invalid.length > 0 && (
        <p role="alert" className="text-sm text-destructive">
          {t('invalid')}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          disabled={list.length >= LONGEST_SITE_LIST}
          onClick={() => {
            change([...list, BLANK])
          }}
        >
          {t('add')}
        </Button>
        <SubmitButton pending={form.pending} label={t('save')} pendingLabel={t('working')} />
        {stored !== null && (
          <Button
            type="button"
            variant="ghost"
            disabled={form.pending}
            onClick={() => {
              void form.run({ entries: null })
            }}
          >
            {t('restore')}
          </Button>
        )}
      </div>
      {saved && <p role="status">{t('saved')}</p>}
      <FormFailure failure={form.failure} />
    </form>
  )
}
