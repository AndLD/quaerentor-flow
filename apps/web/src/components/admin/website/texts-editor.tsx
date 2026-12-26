'use client'

import {
  ASKED_SITE_LANGUAGES,
  type BotLanguage,
  saveSiteTextsSchema,
  SITE_LANGUAGES,
  type SiteLanguage,
  type SiteTexts,
  type SiteTextScope
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { SubmitButton } from '@/components/account/submit-button'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { DEFAULT_LOCALE, LOCALE_NAMES, LOCALES } from '@/i18n/locales'
import { LanguageTabs, languageTabId } from '../language-tabs'
import { useSiteSave } from './use-site-save'

/** The name of a group among the editor's messages: no word of the content that an admin can hide, since every page carries these messages. */
const GROUP: Readonly<Record<SiteTextScope, 'landing' | 'project'>> = {
  landing: 'landing',
  'social-project': 'project'
}

/** A text of a group, with the words the web app ships with, in each language. */
export interface ShippedText {
  readonly key: string
  readonly shipped: Readonly<Record<SiteLanguage, string>>
}

/** The texts of a part of a page: the entries whose keys share their first words. */
export interface TextSection {
  readonly name: string
  readonly entries: readonly ShippedText[]
}

type Values = Readonly<Record<string, Readonly<Partial<Record<SiteLanguage, string>>>>>

/** What a field holds: nothing for a key or a language that the values do not have. */
const fieldOf = (values: Values, key: string, language: SiteLanguage): string => values[key]?.[language] ?? ''

/** What the fields hold: the text that was set, else the shipped one. */
const valuesOf = (sections: readonly TextSection[], set: SiteTexts): Values =>
  Object.fromEntries(
    sections.flatMap(({ entries }) =>
      entries.map(({ key, shipped }) => [
        key,
        Object.fromEntries(
          SITE_LANGUAGES.map((language) => [language, set[key]?.[language] ?? shipped[language]])
        ) as Record<SiteLanguage, string>
      ])
    )
  )

/**
 * The texts to send: a language whose field is blank or holds the shipped text sets nothing, so the shipped one shows; a key with no language
 * set is not sent at all. The whole set is sent, because a save replaces the one before.
 */
export function textsToSend(sections: readonly TextSection[], values: Values): SiteTexts {
  const texts: SiteTexts = {}
  for (const { entries } of sections) {
    for (const { key, shipped } of entries) {
      const chosen = Object.fromEntries(
        SITE_LANGUAGES.flatMap((locale) => {
          const text = fieldOf(values, key, locale).trim()
          return text === '' || text === shipped[locale] ? [] : [[locale, text] as const]
        })
      )
      if (Object.keys(chosen).length > 0) texts[key] = chosen
    }
  }
  return texts
}

/** The texts of one group of the website, by section, each in both languages beside the shipped words (task 14.10). */
export function TextsEditor({
  scope,
  sections,
  set
}: {
  scope: SiteTextScope
  sections: readonly TextSection[]
  set: SiteTexts
}): JSX.Element {
  const t = useTranslations('AdminWebsite.texts')
  const [values, setValues] = useState<Values>(() => valuesOf(sections, set))
  const { form, saved, edited } = useSiteSave(saveSiteTextsSchema, (api, body) =>
    api.PUT('/admin/site-content/texts/{scope}', { params: { path: { scope } }, body })
  )
  const [active, setActive] = useState<BotLanguage>(DEFAULT_LOCALE)
  const change = (key: string, locale: SiteLanguage, text: string): void => {
    edited()
    setValues((before) => ({ ...before, [key]: { ...before[key], [locale]: text } }))
  }
  /** A language is empty when a text of it is blank: the shipped text then shows, never an empty place. */
  const isEmpty = (language: BotLanguage): boolean =>
    sections.some(({ entries }) => entries.some(({ key }) => fieldOf(values, key, language).trim() === ''))
  const panel = `texts-${scope}-panel`
  return (
    <form
      noValidate
      aria-label={t(`${GROUP[scope]}.title`)}
      data-testid={`texts-${scope}`}
      className="grid gap-4 rounded-xl border bg-card p-4"
      onSubmit={(event) => {
        event.preventDefault()
        void form.run({ texts: textsToSend(sections, values) })
      }}
    >
      <h2 className="text-lg font-semibold">{t(`${GROUP[scope]}.title`)}</h2>
      <p className="text-muted-foreground">{t(`${GROUP[scope]}.lead`)}</p>
      <p className="text-sm text-muted-foreground">{t('hint')}</p>
      <LanguageTabs
        editor={panel}
        languages={LOCALES}
        active={active}
        asked={ASKED_SITE_LANGUAGES}
        isEmpty={isEmpty}
        onSelect={setActive}
      />
      <div id={panel} role="tabpanel" aria-labelledby={languageTabId(panel, active)} className="grid gap-4">
        {sections.map(({ name, entries }) => (
          <details key={name} className="rounded-lg border px-4 py-3">
            <summary className="min-h-6 cursor-pointer font-medium">{name}</summary>
            <div className="grid gap-5 pt-4">
              {entries.map(({ key, shipped }) => (
                <fieldset key={key} className="grid gap-2">
                  <legend className="font-mono text-xs text-muted-foreground">{key}</legend>
                  <label className="grid gap-1 text-sm">
                    <span>{LOCALE_NAMES[active]}</span>
                    <Textarea
                      name={`${key}.${active}`}
                      value={fieldOf(values, key, active)}
                      onChange={(event) => {
                        change(key, active, event.target.value)
                      }}
                    />
                  </label>
                  <Button
                    type="button"
                    variant="ghost"
                    className="w-fit"
                    onClick={() => {
                      edited()
                      // Only the language on the screen: the others are not in sight, and a stored text of theirs is not the admin's to lose unseen
                      setValues((before) => ({ ...before, [key]: { ...before[key], [active]: shipped[active] } }))
                    }}
                  >
                    {t('restore')}
                  </Button>
                </fieldset>
              ))}
            </div>
          </details>
        ))}
      </div>
      {form.invalid.length > 0 && (
        <p role="alert" className="text-sm text-destructive">
          {t('invalid')}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton pending={form.pending} label={t('save')} pendingLabel={t('working')} />
      </div>
      {saved && <p role="status">{t('saved')}</p>}
      <FormFailure failure={form.failure} />
    </form>
  )
}
