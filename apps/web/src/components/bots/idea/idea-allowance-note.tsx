'use client'

import type { IdeaAllowance } from '@quaerentor/contracts'
import { useLocale, useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Link } from '@/i18n/navigation'
import { type AllowanceNote, type ResetWords, resetWordsOf } from '@/lib/bots/idea-allowance'
import { useMinuteClock } from '@/lib/bots/use-idea-allowance'
import { KEYS_PATH } from '@/lib/session/areas'

/** The id of the form of a bot made by hand, which the way to it names. */
export const BY_HAND_ID = 'new-bot'

/** The way to the form of a bot made by hand, on the same page. */
function ByHand(): JSX.Element {
  const t = useTranslations('Idea.allowance')
  return (
    <a href={`#${BY_HAND_ID}`} className="tap-line w-fit font-medium underline underline-offset-4">
      {t('byHand')}
    </a>
  )
}

/** The time to the reset in hours and minutes, with none that is nought. */
function waitOf({ hours, minutes }: ResetWords, t: ReturnType<typeof useTranslations<'Idea.allowance'>>): string {
  if (hours === 0) return t('waitMinutes', { minutes })
  return minutes === 0 ? t('waitHours', { hours }) : t('waitHoursMinutes', { hours, minutes })
}

interface IdeaAllowanceNoteProps {
  allowance: IdeaAllowance
  note: AllowanceNote
  /** The time zone of the user's account, in which the moment when all are back is written. */
  timeZone: string
}

/**
 * How many suggestions are left, of how many, and the one moment when all are back (I-237): one calm line under the field while the user may
 * still make more bots than they have suggestions left; where none are left or the service's own are used up, what that means and the way on.
 * No number of the service's own day is told.
 */
export function IdeaAllowanceNote({ allowance, note, timeZone }: IdeaAllowanceNoteProps): JSX.Element | null {
  const t = useTranslations('Idea.allowance')
  const locale = useLocale()
  const now = useMinuteClock(allowance.readAt)
  if (note.kind === 'hidden') return null
  if (note.kind === 'service') {
    return (
      <div role="status" className="grid gap-2 rounded-md border p-3 text-sm">
        <p className="font-medium">{t('serviceNone')}</p>
        <p data-selectable>{t('serviceKey')}</p>
        <div className="flex flex-wrap gap-x-4">
          <Link href={KEYS_PATH} className="tap-line w-fit font-medium underline underline-offset-4">
            {t('addKey')}
          </Link>
          {note.byHand && <ByHand />}
        </div>
      </div>
    )
  }
  const when = allowance.resetsAt === null ? null : resetWordsOf(allowance.resetsAt, now, timeZone, locale)
  const wait = when === null ? '' : waitOf(when, t)
  const back = when === null ? null : t('back', { most: allowance.most, day: when.day, time: when.time, wait })
  if (note.kind === 'none') {
    return (
      <div role="status" className="grid gap-2 rounded-md border p-3 text-sm">
        <p className="font-medium">{t('none')}</p>
        {back !== null && <p data-selectable>{back}</p>}
        {note.byHand && (
          <>
            <p>{t('byHandNow')}</p>
            <ByHand />
          </>
        )}
      </div>
    )
  }
  return (
    <div className="grid gap-1 text-sm text-muted-foreground">
      <p data-selectable>
        {back === null
          ? t('untouched', { most: allowance.most })
          : `${t('left', { left: allowance.left, most: allowance.most })} ${back}`}
      </p>
      <p>{t('eachCounts')}</p>
    </div>
  )
}
