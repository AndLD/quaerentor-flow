'use client'

import {
  API_ERROR_CODE,
  type Bot,
  MAX_LOOK_BACK_HOURS,
  MIN_MINUTES_BETWEEN_RUNS,
  REVIEW_AT_END,
  REVIEW_WAIT_HOURS
} from '@quaerentor/contracts'
import { type Limit, UNLIMITED } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { CheckField } from '@/components/account/check-field'
import { SelectField } from '@/components/account/select-field'
import { TextField } from '@/components/account/text-field'
import { SaveBar } from '@/components/bots/save-bar'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import {
  SCHEDULE_PROBLEM,
  type ScheduleDraft,
  scheduleDraftOf,
  type ScheduleProblems,
  scheduleProblemsOf,
  withSchedule
} from '@/lib/bots/schedule-draft'
import { useBotSave, useProblemFocus } from '@/lib/bots/use-bot-save'
import { timeZoneName } from '@/lib/settings/time-zones'

/** When a bot runs, in which time zone, how far back a run looks, and for how long its posts stay in the channels. */
export function ScheduleForm({
  bot,
  timeZones,
  runLimit,
  dayLimit
}: {
  bot: Bot
  timeZones: readonly string[]
  /** The runs of the user's bots in 24 hours, and the longest retention period, that the plan allows. */
  runLimit: Limit
  dayLimit: Limit
}): JSX.Element {
  const t = useTranslations('Bots.schedule')
  const [draft, setDraft] = useState<ScheduleDraft>(() => scheduleDraftOf(bot.configuration))
  const [problems, setProblems] = useState<ScheduleProblems>({})
  const formRef = useProblemFocus(problems)
  const save = useBotSave(bot, {
    onSaved: (configuration) => {
      setDraft(scheduleDraftOf(configuration))
    },
    onRefused: (failure) => {
      if (failure !== API_ERROR_CODE.RetentionLimit) return false
      setProblems({ days: SCHEDULE_PROBLEM.DaysLimit })
      return true
    }
  })
  const errorOf = (field: string): string | undefined => {
    const kind = problems[field]
    return kind === undefined
      ? undefined
      : t(`problem.${kind}`, {
          hours: MIN_MINUTES_BETWEEN_RUNS / 60,
          limit: dayLimit,
          window: MAX_LOOK_BACK_HOURS,
          max: REVIEW_WAIT_HOURS.Max
        })
  }
  const change = (part: Partial<ScheduleDraft>): void => {
    save.touch()
    setDraft((current) => ({ ...current, ...part }))
  }
  const timesError = errorOf('times')

  return (
    <form
      ref={formRef}
      noValidate
      className="grid gap-6"
      onSubmit={(event) => {
        event.preventDefault()
        save.touch()
        const changed = withSchedule(save.configuration, draft)
        const found = scheduleProblemsOf(draft, changed)
        setProblems(found)
        if (Object.keys(found).length === 0) save.save(changed)
      }}
    >
      <SettingsCard id="times" title={t('times')} lead={t('timesLead', { hours: MIN_MINUTES_BETWEEN_RUNS / 60 })}>
        {draft.times.map((time, index) => (
          <div key={index} className="flex items-end gap-2">
            <div className="grow">
              <TextField
                name="time"
                type="time"
                label={t('time', { number: index + 1 })}
                value={time}
                error={errorOf(`time-${String(index)}`) ?? (index === 0 ? timesError : undefined)}
                onChange={(event) => {
                  change({ times: draft.times.map((other, at) => (at === index ? event.target.value : other)) })
                }}
              />
            </div>
            <Button
              variant="ghost"
              type="button"
              onClick={() => {
                change({ times: draft.times.filter((_time, at) => at !== index) })
              }}
            >
              {t('removeTime', { number: index + 1 })}
            </Button>
          </div>
        ))}
        {draft.times.length === 0 && timesError !== undefined && (
          <p className="text-sm text-destructive">{timesError}</p>
        )}
        <div className="grid justify-items-start gap-2">
          <Button
            variant="outline"
            type="button"
            onClick={() => {
              change({ times: [...draft.times, ''] })
            }}
          >
            {t('addTime')}
          </Button>
          {runLimit !== UNLIMITED && draft.times.length > runLimit && (
            <p className="text-sm">{t('runLimit', { limit: runLimit })}</p>
          )}
        </div>
        <SelectField
          name="timeZone"
          label={t('timeZone')}
          value={timeZoneName(draft.timeZone)}
          onChange={(event) => {
            change({ timeZone: event.target.value })
          }}
        >
          {timeZones.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </SelectField>
      </SettingsCard>
      <SettingsCard title={t('window')} lead={t('windowLead')}>
        <TextField
          name="lookBackHours"
          label={t('lookBack')}
          hint={t('lookBackHint', { limit: MAX_LOOK_BACK_HOURS })}
          inputMode="numeric"
          value={draft.lookBackHours}
          error={errorOf('lookBackHours')}
          onChange={(event) => {
            change({ lookBackHours: event.target.value })
          }}
        />
      </SettingsCard>
      <SettingsCard id="retention" title={t('retention')} lead={t('retentionLead')}>
        <CheckField
          label={t('deletes')}
          checked={draft.deletes}
          onChange={(deletes) => {
            change({ deletes })
          }}
        />
        {draft.deletes && (
          <TextField
            name="days"
            label={t('days')}
            hint={dayLimit === UNLIMITED ? t('daysHintUnlimited') : t('daysHint', { limit: dayLimit })}
            inputMode="numeric"
            value={draft.days}
            error={errorOf('days')}
            onChange={(event) => {
              change({ days: event.target.value })
            }}
          />
        )}
      </SettingsCard>
      <SettingsCard title={t('review')} lead={t('reviewLead')}>
        <CheckField
          label={t('reviews')}
          checked={draft.review}
          onChange={(review) => {
            change({ review })
          }}
        />
        <p className="text-sm text-muted-foreground">{draft.review ? t('reviewOn') : t('reviewOff')}</p>
        {draft.review && (
          <>
            <TextField
              name="reviewHours"
              label={t('reviewHours')}
              hint={
                draft.reviewNoExpiry ? t('reviewHoursRemind') : t('reviewHoursHint', { max: REVIEW_WAIT_HOURS.Max })
              }
              inputMode="numeric"
              value={draft.reviewHours}
              error={errorOf('reviewHours')}
              onChange={(event) => {
                change({ reviewHours: event.target.value })
              }}
            />
            <CheckField
              label={t('reviewNoExpiry')}
              checked={draft.reviewNoExpiry}
              onChange={(reviewNoExpiry) => {
                // No expiry has no end to publish at and nothing dropped to free: those choices go back to their defaults
                change({
                  reviewNoExpiry,
                  ...(reviewNoExpiry && { reviewAtEnd: REVIEW_AT_END.Drop, reviewFreesItems: false })
                })
              }}
            />
            <SelectField
              name="reviewAtEnd"
              label={t('reviewAtEnd')}
              hint={draft.reviewNoExpiry ? t('reviewAtEndNoExpiry') : t('reviewAtEndHint')}
              value={draft.reviewAtEnd}
              disabled={draft.reviewNoExpiry}
              onChange={(event) => {
                const reviewAtEnd =
                  event.target.value === REVIEW_AT_END.Publish ? REVIEW_AT_END.Publish : REVIEW_AT_END.Drop
                change({ reviewAtEnd, ...(reviewAtEnd === REVIEW_AT_END.Publish && { reviewFreesItems: false }) })
              }}
            >
              <option value={REVIEW_AT_END.Drop}>{t('atEnd.drop')}</option>
              <option value={REVIEW_AT_END.Publish}>{t('atEnd.publish')}</option>
            </SelectField>
            <CheckField
              label={t('reviewFreesItems')}
              checked={draft.reviewFreesItems}
              disabled={draft.reviewNoExpiry || draft.reviewAtEnd === REVIEW_AT_END.Publish}
              onChange={(reviewFreesItems) => {
                change({ reviewFreesItems })
              }}
            />
            <p className="text-sm text-muted-foreground">{t('reviewItemsHint')}</p>
            <p className="text-sm text-muted-foreground">{t('reviewKept')}</p>
            {problems['reviewRules'] !== undefined && (
              <p role="alert" className="text-sm text-destructive">
                {errorOf('reviewRules')}
              </p>
            )}
          </>
        )}
      </SettingsCard>
      <SaveBar save={save} refused={Object.keys(problems).length > 0} />
    </form>
  )
}
