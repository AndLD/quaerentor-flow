'use client'

import { givePlanGrantSchema, type UserPlanGrants } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useEffect, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { SelectField } from '@/components/account/select-field'
import { SubmitButton } from '@/components/account/submit-button'
import { TextField } from '@/components/account/text-field'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { createApiClient } from '@/lib/api/client'
import { type Failure, failureOf, NETWORK_FAILURE } from '@/lib/forms/failure'
import { useApiForm } from '@/lib/forms/use-api-form'
import { useZonedTime } from '@/lib/time/use-zoned-time'
import { zonedInputToIso } from '@/lib/time/zoned-input'

/** How a gift ends: when an admin takes it back, or at a time. */
const ENDS = { Never: 'never', At: 'at' } as const
type Ends = (typeof ENDS)[keyof typeof ENDS]

/** The plan that everyone has, which is never given. */
const FREE_PLAN = 'free'

/**
 * The free subscription of a user (task 17.6): a plan of the catalog given for nothing, with an end or without. It is no payment. An admin with
 * `plans.manage` gives it, sees the gift in force and the gifts before it, and takes it back; a gift with an end ends by itself. The limits raised
 * for the user stay as they are and are set in the card of the limits.
 */
export function UserPlanCard({
  userId,
  plan,
  plans,
  timeZone,
  onChanged
}: {
  userId: string
  plan: string
  /** The plans of the catalog, hidden ones too. */
  plans: readonly { readonly id: string; readonly name: string }[]
  /** The admin's own time zone, in which the end is read and the times are shown. */
  timeZone: string
  onChanged: (plan: string) => void
}): JSX.Element {
  const t = useTranslations('AdminUsers.givePlan')
  const zoned = useZonedTime(timeZone)
  const [api] = useState(() => createApiClient())
  const [grants, setGrants] = useState<UserPlanGrants | null>(null)
  const [unavailable, setUnavailable] = useState(false)
  const givable = plans.filter(({ id }) => id !== FREE_PLAN)
  const [chosen, setChosen] = useState(givable[0]?.id ?? '')
  const [ends, setEnds] = useState<Ends>(ENDS.Never)
  const [endsAt, setEndsAt] = useState('')
  const [unreadable, setUnreadable] = useState(false)
  const [taking, setTaking] = useState(false)
  const [takeFailure, setTakeFailure] = useState<Failure | null>(null)
  const nameOf = (id: string): string => plans.find((each) => each.id === id)?.name ?? id

  useEffect(() => {
    let current = true
    api.GET('/admin/users/{userId}/plan-grants', { params: { path: { userId } } }).then(
      ({ data }) => {
        if (!current) return
        if (data === undefined) setUnavailable(true)
        else setGrants(data)
      },
      () => {
        if (current) setUnavailable(true)
      }
    )
    return () => {
      current = false
    }
  }, [api, userId])

  const changed = (answer: UserPlanGrants): void => {
    setGrants(answer)
    onChanged(answer.plan)
  }
  const form = useApiForm({
    schema: givePlanGrantSchema,
    send: (body) => api.POST('/admin/users/{userId}/plan-grants', { params: { path: { userId } }, body }),
    onSuccess: (_body, answer) => {
      changed(answer)
    }
  })

  async function takeBack(grantId: string): Promise<void> {
    setTaking(true)
    setTakeFailure(null)
    try {
      const { data, error } = await api.DELETE('/admin/users/{userId}/plan-grants/{grantId}', {
        params: { path: { userId, grantId } }
      })
      if (data === undefined) setTakeFailure(failureOf(error))
      else changed(data)
    } catch {
      setTakeFailure(NETWORK_FAILURE)
    } finally {
      setTaking(false)
    }
  }

  const inForce = grants?.inForce ?? null
  return (
    <SettingsCard title={t('title')} lead={t('lead')}>
      <div className="grid gap-4">
        <p className="text-sm">{t('now', { plan: nameOf(grants?.plan ?? plan) })}</p>
        {grants === null ? (
          <p role="status" className="text-sm text-muted-foreground">
            {t(unavailable ? 'unavailable' : 'loading')}
          </p>
        ) : inForce === null ? (
          <p className="text-sm text-muted-foreground">{t('none')}</p>
        ) : (
          <div className="grid gap-2" data-testid="plan-in-force">
            <p data-selectable className="text-sm [overflow-wrap:anywhere]">
              {inForce.endsAt === null
                ? t('inForceNoEnd', { plan: nameOf(inForce.plan), from: zoned.time(inForce.startsAt) })
                : t('inForceEnds', {
                    plan: nameOf(inForce.plan),
                    from: zoned.time(inForce.startsAt),
                    end: zoned.time(inForce.endsAt)
                  })}
            </p>
            <Button
              type="button"
              variant="outline"
              className="w-fit"
              disabled={taking}
              onClick={() => {
                void takeBack(inForce.id)
              }}
            >
              {t(taking ? 'takingBack' : 'takeBack')}
            </Button>
            <FormFailure failure={takeFailure} />
          </div>
        )}
        <form
          noValidate
          aria-label={t('form')}
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault()
            const end = ends === ENDS.Never ? null : zonedInputToIso(endsAt, timeZone)
            setUnreadable(ends === ENDS.At && end === null)
            if (ends === ENDS.At && end === null) return
            void form.run({ plan: chosen, endsAt: end })
          }}
        >
          <SelectField
            name="plan"
            label={t('plan')}
            value={chosen}
            onChange={(event) => {
              setChosen(event.target.value)
            }}
          >
            {givable.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </SelectField>
          <fieldset className="grid gap-2">
            <legend className="text-sm font-medium">{t('endsLegend')}</legend>
            {Object.values(ENDS).map((value) => (
              <label key={value} className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="ends"
                  value={value}
                  checked={ends === value}
                  onChange={() => {
                    setEnds(value)
                  }}
                />
                {value === ENDS.Never ? t('endsNever') : t('endsAt')}
              </label>
            ))}
          </fieldset>
          {ends === ENDS.At && (
            <TextField
              name="endsAt"
              type="datetime-local"
              label={t('endsAtLabel')}
              hint={t('zone', { zone: timeZone })}
              value={endsAt}
              error={unreadable ? t('endsAtError') : undefined}
              onChange={(event) => {
                setEndsAt(event.target.value)
              }}
            />
          )}
          <p className="text-sm text-muted-foreground">{t('note')}</p>
          <SubmitButton pending={form.pending} label={t('give')} pendingLabel={t('giving')} />
          <FormFailure failure={form.failure} />
        </form>
        {grants !== null && grants.history.length > 0 && (
          <div className="grid gap-2">
            <h3 className="text-sm font-medium">{t('history')}</h3>
            <ul className="grid gap-1 text-sm">
              {grants.history.map((grant) => (
                <li key={grant.id} data-selectable className="[overflow-wrap:anywhere]">
                  {t('historyLine', {
                    plan: nameOf(grant.plan),
                    from: zoned.time(grant.startsAt),
                    end: grant.endsAt === null ? t('noEnd') : t('until', { end: zoned.time(grant.endsAt) }),
                    how: grant.endReason === null ? t('inForce') : t(`ended.${grant.endReason}`)
                  })}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </SettingsCard>
  )
}
