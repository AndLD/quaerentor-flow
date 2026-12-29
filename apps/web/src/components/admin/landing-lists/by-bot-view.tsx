'use client'

import {
  ADMIN_BOTS_LIBRARY_SORT,
  type AdminBotsLibrarySort,
  type AdminLibraryBot,
  landingCapacityOf,
  SITE_LANGUAGES,
  type SiteLanguage
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useEffect, useId, useState } from 'react'
import { CheckField } from '@/components/account/check-field'
import { FormFailure } from '@/components/account/form-failure'
import { SearchButton } from '@/components/account/search-button'
import { SelectField } from '@/components/account/select-field'
import { TextField } from '@/components/account/text-field'
import { Button } from '@/components/ui/button'
import { LOCALE_NAMES } from '@/i18n/locales'
import type { LandingLists } from './use-landing-lists'
import { usePublicBots } from './use-public-bots'

/** A public bot with a box for each language of the website, the bot's position in that list beside it. A tick puts it at the end of the list, an untick takes it out. */
function BotBoxes({ bot, lists }: { bot: AdminLibraryBot; lists: LandingLists }): JSX.Element {
  const t = useTranslations('AdminBotsLibrary.landingLists')
  const fullId = useId()
  const busy = lists.listForm.pending || lists.copyForm.pending || !lists.canManage
  const { settings, lists: all } = lists.state
  return (
    <li data-testid="landing-bot-row" data-bot-id={bot.botId} className="grid gap-3 rounded-xl border bg-card p-3">
      <span data-selectable className="font-medium [overflow-wrap:anywhere]">
        {bot.name}
      </span>
      <div role="group" aria-label={t('boxesOf', { name: bot.name })} className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {SITE_LANGUAGES.map((language: SiteLanguage) => {
          const ids = all.find((list) => list.language === language)?.bots.map(({ botId }) => botId) ?? []
          const at = ids.indexOf(bot.botId)
          const ticked = at !== -1
          const full = !ticked && ids.length >= landingCapacityOf(settings)
          return (
            <div key={language} className="grid gap-0.5">
              <div className="flex flex-wrap items-center gap-x-2">
                <CheckField
                  label={LOCALE_NAMES[language]}
                  checked={ticked}
                  disabled={busy || full}
                  {...(full && { describedBy: `${fullId}-${language}` })}
                  onChange={(on) => {
                    void lists.save(
                      language,
                      on ? [...ids, bot.botId] : ids.filter((id) => id !== bot.botId)
                    )
                  }}
                />
                {ticked && (
                  <span className="text-sm text-muted-foreground" data-testid="landing-position">
                    {t('position', { place: at + 1 })}
                  </span>
                )}
              </div>
              {full && (
                <span id={`${fullId}-${language}`} className="text-sm text-muted-foreground">
                  {t('listFull', { language: LOCALE_NAMES[language] })}
                </span>
              )}
            </div>
          )
        })}
      </div>
    </li>
  )
}

/**
 * The second view: the public bots, searched and sorted as the library's list of this page is (and changing no order), each with a box for each language. It reads
 * the same lists as the first, so a change in either shows in both.
 */
export function ByBotView({ lists }: { lists: LandingLists }): JSX.Element {
  const t = useTranslations('AdminBotsLibrary.landingLists')
  const library = useTranslations('AdminBotsLibrary')
  const sortLabels = useTranslations('AdminBotsLibrary.sort')
  const found = usePublicBots()
  const [text, setText] = useState('')
  const [sort, setSort] = useState<AdminBotsLibrarySort>(ADMIN_BOTS_LIBRARY_SORT.Published)
  const { search } = found
  useEffect(() => {
    void search('', ADMIN_BOTS_LIBRARY_SORT.Published)
    // Once, on opening: the next reads are the admin's own searches
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <div className="grid gap-4">
      <p className="text-sm text-muted-foreground">{t('byBotLead')}</p>
      <form
        noValidate
        role="search"
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault()
          void found.search(text, sort)
        }}
      >
        <TextField
          action={<SearchButton pending={found.form.pending} label={t('add.search')} pendingLabel={t('add.searching')} />}
          name="landing-bots-search"
          type="search"
          label={t('add.searchLabel')}
          autoComplete="off"
          value={text}
          onChange={(event) => {
            setText(event.target.value)
          }}
        />
        <SelectField
          name="landing-bots-sort"
          label={t('sortLabel')}
          value={sort}
          onChange={(event) => {
            setSort(event.target.value as AdminBotsLibrarySort)
          }}
        >
          {Object.values(ADMIN_BOTS_LIBRARY_SORT).map((value) => (
            <option key={value} value={value}>
              {sortLabels(value)}
            </option>
          ))}
        </SelectField>
      </form>
      <FormFailure failure={found.form.failure ?? lists.listForm.failure} />
      {found.list === null ? null : found.list.bots.length === 0 ? (
        <p className="text-muted-foreground">{t('add.none')}</p>
      ) : (
        <ul aria-label={t('botsList')} className="grid gap-3">
          {found.list.bots.map((bot) => (
            <BotBoxes key={bot.botId} bot={bot} lists={lists} />
          ))}
        </ul>
      )}
      {found.list !== null && found.list.pages > 1 && (
        <nav aria-label={library('pages')} className="flex flex-wrap items-center gap-3">
          <Button
            variant="outline"
            disabled={found.form.pending || found.list.page <= 1}
            onClick={() => {
              void found.turn((found.list?.page ?? 1) - 1)
            }}
          >
            {library('previous')}
          </Button>
          <span className="text-sm">{library('pageOf', { page: found.list.page, pages: found.list.pages })}</span>
          <Button
            variant="outline"
            disabled={found.form.pending || found.list.page >= found.list.pages}
            onClick={() => {
              void found.turn((found.list?.page ?? 1) + 1)
            }}
          >
            {library('next')}
          </Button>
        </nav>
      )}
    </div>
  )
}
