'use client'

import type { BotProfile } from '@quaerentor/contracts'
import { useLocale, useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { localeOf } from '@/i18n/locales'
import { dayText } from '@/lib/bots-library/day'
import { LibraryDifferences } from './library-differences'

/**
 * What the library shows of the bot and what it does not show yet (I-199): everyone reads a snapshot, made when the bot was published and when its user
 * pressed "Update in the library", so a save of the bot reaches the public only by that press. The button is offered while the bot as it is saved and its
 * snapshot differ, with what differs in plain words; where an admin reads updates first, the user is told so, and only that.
 *
 * One update waits at a time (I-211): while an admin reads one, the button is locked and says why, the changes go on staying in the bot, and "Take back the
 * update" deletes the one that waits and nothing else. A first publishing that waits is taken back where it was asked for, by the switch.
 */
export function SnapshotCard({
  profile,
  pending,
  onUpdate,
  onTakeBack
}: {
  profile: BotProfile
  pending: boolean
  onUpdate: () => Promise<void>
  onTakeBack: () => Promise<void>
}): JSX.Element | null {
  const t = useTranslations('Bots.library.snapshot')
  const locale = localeOf(useLocale())
  const { snapshot } = profile
  if (!profile.published || (snapshot.publicAt === null && snapshot.waitingAt === null)) return null
  const differs = snapshot.differences.length > 0
  const takesBack = snapshot.locked && snapshot.publicAt !== null
  // The button is there while the bot differs from its snapshot, and while an update waits it stays, locked, whatever differs: it says why it cannot be pressed
  const offersUpdate = differs || takesBack
  // Who made what waits (I-203): an automatic change, which the checkbox follows or not, or a change by hand, which keeps the automatic ones with it
  const note = snapshot.automatic
    ? profile.autoUpdate
      ? ('automaticOn' as const)
      : ('automaticOff' as const)
    : profile.autoUpdate
      ? ('handWaits' as const)
      : null
  return (
    <SettingsCard title={t('title')} lead={t('lead')}>
      {snapshot.publicAt !== null && (
        <p data-selectable className="text-sm font-medium" data-testid="snapshot-made">
          {t('made', { day: dayText(snapshot.publicAt, locale) })}
        </p>
      )}
      {snapshot.waitingAt !== null && (
        <p role="status" className="text-sm" data-testid="snapshot-waiting">
          {t(snapshot.publicAt === null ? 'waitingFirst' : 'waiting', { day: dayText(snapshot.waitingAt, locale) })}
        </p>
      )}
      {snapshot.rejectedReason !== null && (
        <p role="alert" data-selectable className="text-sm text-destructive [overflow-wrap:anywhere]">
          {t('rejected', { reason: snapshot.rejectedReason })}
        </p>
      )}
      {differs ? (
        <div className="grid gap-2" data-testid="snapshot-differs">
          <p className="text-sm font-medium">{t('differs')}</p>
          <LibraryDifferences areas={snapshot.differences} />
        </div>
      ) : (
        <p className="text-sm text-muted-foreground" data-testid="snapshot-upToDate">
          {t('upToDate')}
        </p>
      )}
      {differs && note !== null && (
        <p className="text-sm text-muted-foreground" data-testid="snapshot-automatic">
          {t(note)}
        </p>
      )}
      {snapshot.hiddenRuns > 0 && (
        <p role="status" className="text-sm" data-testid="snapshot-hidden-runs">
          {t('hiddenRuns', { count: snapshot.hiddenRuns })}
        </p>
      )}
      {snapshot.locked && offersUpdate && (
        <p className="text-sm text-muted-foreground" data-testid="update-locked">
          {t('locked')}
        </p>
      )}
      {!snapshot.locked && differs && profile.reviewRequired && (
        <p className="text-sm text-muted-foreground" data-testid="update-review-required">
          {t('reviewRequired')}
        </p>
      )}
      {offersUpdate && (
        <Button
          type="button"
          className="w-fit"
          disabled={pending || snapshot.locked}
          onClick={() => {
            void onUpdate()
          }}
        >
          {t('update')}
        </Button>
      )}
      {takesBack && (
        <div className="grid gap-2" data-testid="snapshot-take-back">
          <p className="text-sm text-muted-foreground">{t('takeBackNote')}</p>
          <Button
            type="button"
            variant="outline"
            className="w-fit"
            disabled={pending}
            onClick={() => {
              void onTakeBack()
            }}
          >
            {t('takeBack')}
          </Button>
        </div>
      )}
    </SettingsCard>
  )
}
