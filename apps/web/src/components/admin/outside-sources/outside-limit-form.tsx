'use client'

import {
  OUTSIDE_LIMIT_BOUNDS,
  OUTSIDE_LIMIT_PROBLEM,
  type OutsideLimit,
  outsideLimitProblem,
  outsideLimitSchema,
  type OutsideSource
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { TextField } from '@/components/account/text-field'
import { Button } from '@/components/ui/button'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { bodyOf, fieldsOf, type LimitFields, switchedOff, switchedOn } from './limit-body'

/** The limit of a source: its numbers to change, the switch that turns it off and on, the default to put back, and the tries; a change holds from the next request. */
export function OutsideLimitForm({
  source,
  onChanged
}: {
  source: OutsideSource
  onChanged: (source: OutsideSource) => void
}): JSX.Element {
  const t = useTranslations('AdminOutsideSources.limit')
  const [api] = useState(() => createApiClient())
  const [fields, setFields] = useState<LimitFields>(() => fieldsOf(source.limit))
  const path = { params: { path: { source: source.id } } }
  const save = useApiForm({
    schema: outsideLimitSchema,
    send: (body) => api.PUT('/admin/outside-sources/{source}/limit', { ...path, body }),
    onSuccess: (_body, next) => {
      setFields(fieldsOf(next.limit))
      onChanged(next)
    }
  })
  const reset = useApiForm({
    schema: z.object({}),
    send: () => api.DELETE('/admin/outside-sources/{source}/limit', path),
    onSuccess: (_body, next) => {
      setFields(fieldsOf(next.limit))
      onChanged(next)
    }
  })
  const set = (name: keyof LimitFields) => (event: { target: { value: string } }) => {
    setFields((was) => ({ ...was, [name]: event.target.value }))
  }
  const body = bodyOf(fields)
  const problem = save.invalid.includes('pause') ? pauseProblem(body, t) : undefined
  const number = (name: string, most: number): string | undefined =>
    save.invalid.includes(name) ? t('errors.count', { most }) : undefined
  const pending = save.pending || reset.pending
  /** Sets a limit that the buttons make, with no form to fill. */
  const put = (limit: OutsideLimit): void => {
    void save.run(limit)
  }

  return (
    <form
      noValidate
      aria-label={t('formLabel', { source: source.id })}
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        void save.run(body)
      }}
    >
      <div className="grid gap-3 @sm:grid-cols-2">
        <TextField
          name="pauseFrom"
          label={t('pauseFrom')}
          inputMode="decimal"
          autoComplete="off"
          value={fields.pauseFrom}
          error={problem}
          onChange={set('pauseFrom')}
        />
        <TextField
          name="pauseTo"
          label={t('pauseTo')}
          inputMode="decimal"
          autoComplete="off"
          value={fields.pauseTo}
          onChange={set('pauseTo')}
        />
        <TextField
          name="perMinute"
          label={t('perMinute')}
          inputMode="numeric"
          autoComplete="off"
          value={fields.perMinute}
          error={number('perMinute', OUTSIDE_LIMIT_BOUNDS.mostPerMinute)}
          onChange={set('perMinute')}
        />
        <TextField
          name="perHour"
          label={t('perHour')}
          inputMode="numeric"
          autoComplete="off"
          value={fields.perHour}
          error={number('perHour', OUTSIDE_LIMIT_BOUNDS.mostPerHour)}
          onChange={set('perHour')}
        />
        <TextField
          name="atOnce"
          label={t('atOnce')}
          inputMode="numeric"
          autoComplete="off"
          value={fields.atOnce}
          error={number('atOnce', OUTSIDE_LIMIT_BOUNDS.mostAtOnce)}
          onChange={set('atOnce')}
        />
        <TextField
          name="tries"
          label={t('tries')}
          hint={t('triesHint', { min: OUTSIDE_LIMIT_BOUNDS.minTries, max: OUTSIDE_LIMIT_BOUNDS.maxTries })}
          inputMode="numeric"
          autoComplete="off"
          value={fields.tries}
          error={
            save.invalid.includes('tries')
              ? t('errors.tries', { min: OUTSIDE_LIMIT_BOUNDS.minTries, max: OUTSIDE_LIMIT_BOUNDS.maxTries })
              : undefined
          }
          onChange={set('tries')}
        />
      </div>
      <p className="text-sm text-muted-foreground">{t('emptyIsOff')}</p>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending}>
          <PendingLabel pending={save.pending} label={t('save')} pendingLabel={t('saving')} />
        </Button>
        {source.unlimited ? (
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => {
              put(switchedOn(source.defaultLimit, isUnlimitedLimit(source.defaultLimit), source.limit.tries))
            }}
          >
            {t('switchOn')}
          </Button>
        ) : (
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => {
              put(switchedOff(source.limit))
            }}
          >
            {t('switchOff')}
          </Button>
        )}
        {source.changed && (
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => {
              void reset.run({})
            }}
          >
            <PendingLabel pending={reset.pending} label={t('putBack')} pendingLabel={t('working')} />
          </Button>
        )}
      </div>
      <FormFailure failure={save.failure ?? reset.failure} />
    </form>
  )
}

/** Whether the code's default holds nothing back. */
const isUnlimitedLimit = (limit: OutsideLimit): boolean =>
  limit.pause === null && limit.perMinute === null && limit.perHour === null && limit.atOnce === null

/** The words of what is wrong with the pause that the fields hold: the reason the route would give, or the form of the numbers. */
function pauseProblem(
  body: Record<string, unknown>,
  t: (key: string, values?: Record<string, number>) => string
): string {
  const pause = body['pause']
  if (
    typeof pause === 'object' &&
    pause !== null &&
    typeof (pause as { fromMs: unknown }).fromMs === 'number' &&
    typeof (pause as { toMs: unknown }).toMs === 'number'
  ) {
    const reason = outsideLimitProblem({ pause: pause as { fromMs: number; toMs: number } })
    if (reason === OUTSIDE_LIMIT_PROBLEM.PauseOrder) return t('errors.pauseOrder')
    if (reason === OUTSIDE_LIMIT_PROBLEM.PauseLong) {
      return t('errors.pauseLong', { seconds: OUTSIDE_LIMIT_BOUNDS.longestPauseMs / 1000 })
    }
  }
  return t('errors.pauseShape')
}
