'use client'

import { LANDING_RESERVE_MAX, LANDING_SHOWN_MAX, LANDING_SHOWN_MIN, type LandingState } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useId, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { TextField } from '@/components/account/text-field'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { ByBotView } from './by-bot-view'
import { ByLanguageView } from './by-language-view'
import { type LandingLists, useLandingLists } from './use-landing-lists'

const VIEW = { Language: 'language', Bot: 'bot' } as const
type View = (typeof VIEW)[keyof typeof VIEW]

/** The two numbers of the landing page, the same for every language: how many bots visitors see, and how many places wait in reserve. */
function NumbersForm({ lists }: { lists: LandingLists }): JSX.Element {
  const t = useTranslations('AdminBotsLibrary.landingLists')
  const { settings } = lists.state
  const [shown, setShown] = useState(String(settings.shown))
  const [reserve, setReserve] = useState(String(settings.reserve))
  const { settingsForm } = lists
  return (
    <form
      noValidate
      aria-label={t('numbers.title')}
      className="grid gap-3"
      onSubmit={(event) => {
        event.preventDefault()
        void lists.saveSettings({ shown: Number(shown), reserve: Number(reserve) })
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField
          name="landing-shown"
          type="number"
          inputMode="numeric"
          min={LANDING_SHOWN_MIN}
          max={LANDING_SHOWN_MAX}
          label={t('numbers.shown')}
          hint={t('numbers.shownHint', { min: LANDING_SHOWN_MIN, max: LANDING_SHOWN_MAX })}
          disabled={!lists.canManage}
          {...(settingsForm.invalid.includes('shown') && {
            error: t('numbers.invalid', { min: LANDING_SHOWN_MIN, max: LANDING_SHOWN_MAX })
          })}
          value={shown}
          onChange={(event) => {
            setShown(event.target.value)
          }}
        />
        <TextField
          name="landing-reserve"
          type="number"
          inputMode="numeric"
          min={0}
          max={LANDING_RESERVE_MAX}
          label={t('numbers.reserve')}
          hint={t('numbers.reserveHint', { max: LANDING_RESERVE_MAX })}
          disabled={!lists.canManage}
          {...(settingsForm.invalid.includes('reserve') && {
            error: t('numbers.invalid', { min: 0, max: LANDING_RESERVE_MAX })
          })}
          value={reserve}
          onChange={(event) => {
            setReserve(event.target.value)
          }}
        />
      </div>
      {lists.canManage && (
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" variant="outline" disabled={settingsForm.pending}>
            <PendingLabel pending={settingsForm.pending} label={t('numbers.save')} pendingLabel={t('saving')} />
          </Button>
          {lists.settingsSaved && (
            <p role="status" className="text-sm text-muted-foreground">
              {t('numbers.saved')}
            </p>
          )}
        </div>
      )}
      <FormFailure failure={settingsForm.failure} />
    </form>
  )
}

/**
 * The bots of the landing page for each language of the website (I-234): the two numbers, and two views of the same lists, by language and by bot. The views hold no
 * data of their own: what one changes the other shows.
 */
export function LandingListsCard({ first, canManage }: { first: LandingState; canManage: boolean }): JSX.Element {
  const t = useTranslations('AdminBotsLibrary.landingLists')
  const lists = useLandingLists(first, canManage)
  const [view, setView] = useState<View>(VIEW.Language)
  const panelId = useId()
  return (
    <SettingsCard title={t('title')} lead={t('lead')} id="landing-lists">
      <NumbersForm
        key={`${String(lists.state.settings.shown)}-${String(lists.state.settings.reserve)}`}
        lists={lists}
      />
      {lists.changedMeanwhile && (
        <p role="status" className="text-sm font-medium" data-testid="landing-changed">
          {t('changedMeanwhile')}
        </p>
      )}
      <div role="tablist" aria-label={t('views')} className="flex flex-wrap gap-2">
        {Object.values(VIEW).map((one) => (
          <button
            key={one}
            type="button"
            role="tab"
            id={`${panelId}-${one}`}
            aria-selected={view === one}
            aria-controls={`${panelId}-panel`}
            className={cn(
              'min-h-9 rounded-md border px-3 text-sm font-medium',
              view === one ? 'bg-primary text-primary-foreground' : 'bg-background'
            )}
            onClick={() => {
              setView(one)
            }}
          >
            {t(`view.${one}`)}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${panelId}-panel`} aria-labelledby={`${panelId}-${view}`}>
        {view === VIEW.Language ? <ByLanguageView lists={lists} /> : <ByBotView lists={lists} />}
      </div>
    </SettingsCard>
  )
}
