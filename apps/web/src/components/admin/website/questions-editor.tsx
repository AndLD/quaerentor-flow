'use client'

import {
  ASKED_SITE_LANGUAGES,
  type BotLanguage,
  LONGEST_SITE_LIST,
  siteQuestionsSchema,
  SITE_LANGUAGES,
  type SiteQuestion,
  textInLanguage
} from '@quaerentor/contracts'
import { useLocale, useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { SubmitButton } from '@/components/account/submit-button'
import { Button } from '@/components/ui/button'
import { Fold } from '@/components/ui/fold'
import { Textarea } from '@/components/ui/textarea'
import { DEFAULT_LOCALE, LOCALE_NAMES, localeOf, LOCALES } from '@/i18n/locales'
import { languageTabId, LanguageTabs } from '../language-tabs'
import { withoutBlankOptional } from '@/lib/site/in-language'
import { moved } from './move'
import { useSiteSave } from './use-site-save'

const BLANK: SiteQuestion = { question: { uk: '', en: '' }, answer: { uk: '', en: '' } }

/** The question of an entry in the admin's language, else the first language that has one: what a folded entry shows of itself. */
function headline(entry: SiteQuestion, language: string): string {
  const first = SITE_LANGUAGES.map((locale) => entry.question[locale]?.trim() ?? '').find((text) => text !== '') ?? ''
  const own = textInLanguage(entry.question, localeOf(language))?.trim() ?? ''
  return own === '' ? first : own
}

/** The indexes of the entries whose fields the schema refuses in a body that is to be sent, and the first language among the refused fields. */
function refusedEntries(body: unknown): { readonly entries: readonly number[]; readonly language: BotLanguage | null } {
  const parsed = siteQuestionsSchema.safeParse(body)
  if (parsed.success) return { entries: [], language: null }
  const found = parsed.error.issues.flatMap(({ path }) =>
    path[0] === 'entries' && typeof path[1] === 'number' ? [path[1]] : []
  )
  const language = parsed.error.issues
    .map(({ path }) => path[3])
    .find((name): name is BotLanguage => SITE_LANGUAGES.some((known) => known === name))
  return { entries: [...new Set(found)], language: language ?? null }
}

/**
 * The questions and answers of the landing page (task 14.10): the list an admin saved, or while none is saved the shipped one, which the first save
 * turns into the admin's own. Each is in both languages; they are added, removed and moved. "Back to the shipped questions" drops the saved list.
 * Each folds by its question and starts folded (I-185); one just added is open, and so is one whose field the save refused, and the order changes on
 * folded ones too.
 */
export function QuestionsEditor({
  saved: stored,
  shipped
}: {
  saved: readonly SiteQuestion[] | null
  shipped: readonly SiteQuestion[]
}): JSX.Element {
  const t = useTranslations('AdminWebsite.questions')
  const language = useLocale()
  const [list, setList] = useState<readonly SiteQuestion[]>(stored ?? shipped)
  /** Whether each entry is open: it moves, goes and comes with its entry. */
  const [open, setOpen] = useState<readonly boolean[]>(() => (stored ?? shipped).map(() => false))
  const { form, saved, edited } = useSiteSave(
    siteQuestionsSchema,
    (api, body) => api.PUT('/admin/site-content/questions', { body }),
    ({ entries }) => {
      if (entries === null) {
        setList(shipped)
        setOpen(shipped.map(() => false))
      }
    }
  )
  const change = (next: readonly SiteQuestion[]): void => {
    edited()
    setList(next)
  }
  const titleOf = (entry: SiteQuestion, index: number): string => {
    const text = headline(entry, language)
    return text === '' ? t('number', { number: index + 1 }) : t('summary', { number: index + 1, text })
  }
  const [active, setActive] = useState<BotLanguage>(DEFAULT_LOCALE)
  /** A language is empty when a question or an answer of it is blank in some entry: an optional one then shows another language's text. */
  const isEmpty = (language: BotLanguage): boolean =>
    list.some(
      ({ question, answer }) => (question[language] ?? '').trim() === '' || (answer[language] ?? '').trim() === ''
    )
  const toggle = (index: number): void => {
    setOpen(open.map((was, at) => (at === index ? !was : was)))
  }
  const place = (next: readonly SiteQuestion[], opened: readonly boolean[]): void => {
    change(next)
    setOpen(opened)
  }
  return (
    <form
      noValidate
      aria-label={t('title')}
      data-testid="questions"
      className="grid gap-4 rounded-xl border bg-card p-4"
      onSubmit={(event) => {
        event.preventDefault()
        const body = {
          entries: list.map(({ question, answer }) => ({
            question: withoutBlankOptional(question),
            answer: withoutBlankOptional(answer)
          }))
        }
        // An entry with a refused field opens, so that the field is seen with the error
        const refused = refusedEntries(body)
        if (refused.entries.length > 0) setOpen(open.map((was, at) => was || refused.entries.includes(at)))
        // and the tab of the language whose field it is, so that the field is on the screen
        if (refused.language !== null) setActive(refused.language)
        void form.run(body)
      }}
    >
      <h2 className="text-lg font-semibold">{t('title')}</h2>
      <p className="text-muted-foreground">{stored === null ? t('leadShipped') : t('lead')}</p>
      <LanguageTabs
        editor="questions-panel"
        languages={LOCALES}
        active={active}
        asked={ASKED_SITE_LANGUAGES}
        isEmpty={isEmpty}
        onSelect={setActive}
      />
      <div
        id="questions-panel"
        role="tabpanel"
        aria-labelledby={languageTabId('questions-panel', active)}
        className="grid gap-4"
      >
        {list.map((entry, index) => (
          <Fold
            key={index}
            title={titleOf(entry, index)}
            opened={open[index] === true}
            onToggle={() => {
              toggle(index)
            }}
            actions={
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  disabled={index === 0}
                  onClick={() => {
                    place(moved(list, index, -1), moved(open, index, -1))
                  }}
                >
                  {t('up', { number: index + 1 })}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={index === list.length - 1}
                  onClick={() => {
                    place(moved(list, index, 1), moved(open, index, 1))
                  }}
                >
                  {t('down', { number: index + 1 })}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    place(
                      list.filter((_other, at) => at !== index),
                      open.filter((_was, at) => at !== index)
                    )
                  }}
                >
                  {t('remove', { number: index + 1 })}
                </Button>
              </div>
            }
          >
            <div key={active} className="grid gap-2">
              <label className="grid gap-1 text-sm">
                <span>{t('question', { language: LOCALE_NAMES[active] })}</span>
                <Textarea
                  name={`question-${String(index)}-${active}`}
                  value={entry.question[active] ?? ''}
                  onChange={(event) => {
                    change(
                      list.map((other, at) =>
                        at === index
                          ? { ...other, question: { ...other.question, [active]: event.target.value } }
                          : other
                      )
                    )
                  }}
                />
              </label>
              <label className="grid gap-1 text-sm">
                <span>{t('answer', { language: LOCALE_NAMES[active] })}</span>
                <Textarea
                  name={`answer-${String(index)}-${active}`}
                  value={entry.answer[active] ?? ''}
                  onChange={(event) => {
                    change(
                      list.map((other, at) =>
                        at === index ? { ...other, answer: { ...other.answer, [active]: event.target.value } } : other
                      )
                    )
                  }}
                />
              </label>
            </div>
          </Fold>
        ))}
      </div>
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
            place([...list, BLANK], [...open, true])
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
