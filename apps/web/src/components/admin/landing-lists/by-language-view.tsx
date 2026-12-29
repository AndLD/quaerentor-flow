'use client'

import {
  ADMIN_BOTS_LIBRARY_SORT,
  landingCapacityOf,
  landingMarksOf,
  SITE_LANGUAGES,
  type SiteLanguage
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { SearchButton } from '@/components/account/search-button'
import { SelectField } from '@/components/account/select-field'
import { TextField } from '@/components/account/text-field'
import { ConfirmedAction } from '@/components/admin/confirmed-action'
import { Button } from '@/components/ui/button'
import { LOCALE_NAMES } from '@/i18n/locales'
import { SortableBots } from './sortable-bots'
import type { LandingLists } from './use-landing-lists'
import { usePublicBots } from './use-public-bots'

/** The public bots that a list does not hold yet, found by a search, each with a button that adds it at the end of the list. */
function AddBot({
  heldIds,
  full,
  disabled,
  onAdd
}: {
  heldIds: ReadonlySet<string>
  full: boolean
  disabled: boolean
  onAdd: (botId: string) => void
}): JSX.Element {
  const t = useTranslations('AdminBotsLibrary.landingLists')
  const found = usePublicBots()
  const [text, setText] = useState('')
  const candidates = found.list?.bots.filter((bot) => !heldIds.has(bot.botId)) ?? []
  return (
    <section aria-labelledby="landing-add" className="grid gap-3 rounded-xl border p-3">
      <h3 id="landing-add" className="text-base font-semibold">
        {t('add.title')}
      </h3>
      {full && (
        <p role="status" className="text-sm font-medium" data-testid="landing-full">
          {t('full')}
        </p>
      )}
      <form
        noValidate
        role="search"
        onSubmit={(event) => {
          event.preventDefault()
          void found.search(text, ADMIN_BOTS_LIBRARY_SORT.Published)
        }}
      >
        <TextField
          action={
            <SearchButton pending={found.form.pending} label={t('add.search')} pendingLabel={t('add.searching')} />
          }
          name="landing-add-search"
          type="search"
          label={t('add.searchLabel')}
          autoComplete="off"
          value={text}
          onChange={(event) => {
            setText(event.target.value)
          }}
        />
      </form>
      <FormFailure failure={found.form.failure} />
      {found.list !== null &&
        (candidates.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('add.none')}</p>
        ) : (
          <ul aria-label={t('add.results')} className="grid gap-2">
            {candidates.map((bot) => (
              <li key={bot.botId} className="flex flex-wrap items-center justify-between gap-2">
                <span data-selectable className="[overflow-wrap:anywhere]">
                  {bot.name}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  disabled={full || disabled}
                  onClick={() => {
                    onAdd(bot.botId)
                  }}
                >
                  {t('add.add', { name: bot.name })}
                </Button>
              </li>
            ))}
          </ul>
        ))}
    </section>
  )
}

/**
 * The first view: a language is chosen and its list stands in the order that visitors see. A bot is moved by dragging or by the buttons, added and taken out; a new
 * order is saved at once and changes that language alone. The order can be given to all the languages.
 */
export function ByLanguageView({ lists }: { lists: LandingLists }): JSX.Element {
  const t = useTranslations('AdminBotsLibrary.landingLists')
  const [language, setLanguage] = useState<SiteLanguage>(SITE_LANGUAGES[0])
  const { settings, lists: all } = lists.state
  const list = all.find((one) => one.language === language)
  const bots = list?.bots ?? []
  const ids = bots.map(({ botId }) => botId)
  const busy = lists.listForm.pending || lists.copyForm.pending || !lists.canManage
  const full = bots.length >= landingCapacityOf(settings)
  const names = { language: LOCALE_NAMES[language] }
  return (
    <div className="grid gap-4">
      <SelectField
        name="landing-language"
        label={t('language')}
        value={language}
        onChange={(event) => {
          setLanguage(event.target.value as SiteLanguage)
        }}
      >
        {SITE_LANGUAGES.map((one) => (
          <option key={one} value={one}>
            {LOCALE_NAMES[one]}
          </option>
        ))}
      </SelectField>
      <p className="text-sm text-muted-foreground">{t('byLanguageLead', names)}</p>
      {bots.length === 0 ? (
        <p className="text-muted-foreground" data-testid="landing-empty">
          {t('empty', names)}
        </p>
      ) : (
        <SortableBots
          bots={bots}
          marks={landingMarksOf(bots, settings)}
          disabled={busy}
          onMove={(from, to) => {
            const next = [...ids]
            const [moved] = next.splice(from, 1)
            if (moved !== undefined) next.splice(to, 0, moved)
            void lists.save(language, next)
          }}
          onTakeOut={(index) => {
            void lists.save(
              language,
              ids.filter((_, at) => at !== index)
            )
          }}
        />
      )}
      <p className="text-sm text-muted-foreground" data-testid="landing-count">
        {t('count', { count: bots.length, capacity: landingCapacityOf(settings) })}
      </p>
      <FormFailure failure={lists.listForm.failure ?? lists.copyForm.failure} />
      {lists.canManage && (
        <>
          <AddBot
            heldIds={new Set(ids)}
            full={full}
            disabled={busy}
            onAdd={(botId) => {
              void lists.save(language, [...ids, botId])
            }}
          />
          <ConfirmedAction
            label={t('copy.label')}
            question={t('copy.question', names)}
            confirmLabel={t('copy.confirm')}
            pending={lists.copyForm.pending}
            failure={null}
            onConfirm={() => {
              void lists.copyOrder(language)
            }}
          />
        </>
      )}
    </div>
  )
}
