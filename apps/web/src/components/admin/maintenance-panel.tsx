'use client'

import {
  type EmailSending,
  MAINTENANCE_STATUS,
  type MaintenanceState,
  startMaintenanceSchema
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { TextField } from '@/components/account/text-field'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { Modal, ModalCancel } from '@/components/ui/modal'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { useZonedTime } from '@/lib/time/use-zoned-time'
import { EmailAlsoBox, emailBoxBody, emailBoxReady, initialEmailBox } from './email-also-box'
import { zonedInputToIso } from '@/lib/time/zoned-input'

const NOTHING = z.object({})

const MODE = { AtOnce: 'once', AtTime: 'time' } as const

/** The maintenance mode (task 14.6): where it is, the form that starts or announces one, and the end or the cancellation of the one there is. */
export function MaintenancePanel({
  initial,
  timeZone,
  sending = null
}: {
  initial: MaintenanceState
  timeZone: string
  /** What the box "Also by email" shows (I-253). */
  sending?: EmailSending | null
}): JSX.Element {
  const t = useTranslations('AdminMaintenance')
  const { time } = useZonedTime(timeZone)
  const [api] = useState(() => createApiClient())
  const [state, setState] = useState(initial)
  const [asking, setAsking] = useState<'start' | 'end' | null>(null)
  const [mode, setMode] = useState<(typeof MODE)[keyof typeof MODE]>(MODE.AtOnce)
  const [startsAt, setStartsAt] = useState('')
  const [expectedEnd, setExpectedEnd] = useState('')
  const [unreadable, setUnreadable] = useState<readonly string[]>([])
  const [box, setBox] = useState(() => initialEmailBox(sending))
  const start = useApiForm({
    schema: startMaintenanceSchema,
    send: (body) => api.PUT('/admin/maintenance', { body }),
    onSuccess: (_body, changed) => {
      setAsking(null)
      setState(changed)
    }
  })
  const end = useApiForm({
    schema: NOTHING,
    send: () => api.DELETE('/admin/maintenance'),
    onSuccess: (_body, changed) => {
      setAsking(null)
      setState(changed)
    }
  })
  const scheduled = state.status === MAINTENANCE_STATUS.Scheduled
  const off = state.status === MAINTENANCE_STATUS.Off

  /** What the form holds as the body of the request; nothing, with the names of the fields that cannot be read, when a time is not a time. */
  function bodyOf(): z.input<typeof startMaintenanceSchema> | null {
    const start = mode === MODE.AtTime ? zonedInputToIso(startsAt, timeZone) : null
    const finish = expectedEnd === '' ? null : zonedInputToIso(expectedEnd, timeZone)
    const wrong = [
      ...(mode === MODE.AtTime && start === null ? ['startsAt'] : []),
      ...(expectedEnd !== '' && finish === null ? ['expectedEnd'] : [])
    ]
    setUnreadable(wrong)
    return wrong.length > 0 ? null : { startsAt: start, expectedEnd: finish, ...emailBoxBody(sending, box) }
  }

  return (
    <div className="grid gap-6">
      <SettingsCard title={t('stateTitle')}>
        <dl className="grid gap-2 text-sm sm:grid-cols-[10rem_1fr]">
          <dt className="text-muted-foreground">{t('status')}</dt>
          <dd data-testid="maintenance-status" className="font-medium">
            {t(`statuses.${state.status}`)}
          </dd>
          {state.startsAt !== null && (
            <>
              <dt className="text-muted-foreground">{scheduled ? t('startsScheduled') : t('startsActive')}</dt>
              <dd data-selectable data-testid="maintenance-starts">
                {time(state.startsAt)}
              </dd>
              <dt className="text-muted-foreground">{t('expectedEnd')}</dt>
              <dd data-selectable data-testid="maintenance-expected-end">
                {state.expectedEnd === null ? t('noEnd') : time(state.expectedEnd)}
              </dd>
            </>
          )}
        </dl>
        {!off && <p className="text-sm text-muted-foreground">{t('endsByAdmin')}</p>}
        {!off && (
          <>
            <FormFailure failure={asking === 'end' ? null : end.failure} />
            <Button
              className="w-fit"
              variant="outline"
              onClick={() => {
                setAsking('end')
              }}
            >
              {scheduled ? t('cancelAnnouncement') : t('end')}
            </Button>
          </>
        )}
      </SettingsCard>
      {off && (
        <SettingsCard id="start" title={t('startTitle')} lead={t('startLead')}>
          <form
            noValidate
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault()
              const body = bodyOf()
              if (body === null) return
              if (mode === MODE.AtOnce) setAsking('start')
              else void start.run(body)
            }}
          >
            <fieldset className="grid gap-2">
              <legend className="text-sm font-medium">{t('modeLegend')}</legend>
              {Object.values(MODE).map((value) => (
                <label key={value} className="flex items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name="mode"
                    value={value}
                    checked={mode === value}
                    onChange={() => {
                      setMode(value)
                    }}
                  />
                  {value === MODE.AtOnce ? t('atOnce') : t('atTime')}
                </label>
              ))}
            </fieldset>
            {mode === MODE.AtTime && (
              <TextField
                name="startsAt"
                type="datetime-local"
                label={t('startsAtLabel')}
                value={startsAt}
                error={
                  unreadable.includes('startsAt') || start.invalid.includes('startsAt') ? t('timeError') : undefined
                }
                onChange={(event) => {
                  setStartsAt(event.target.value)
                }}
              />
            )}
            <TextField
              name="expectedEnd"
              type="datetime-local"
              label={t('endLabel')}
              hint={t('zone', { zone: timeZone })}
              value={expectedEnd}
              error={
                unreadable.includes('expectedEnd') || start.invalid.includes('expectedEnd') ? t('timeError') : undefined
              }
              onChange={(event) => {
                setExpectedEnd(event.target.value)
              }}
            />
            <EmailAlsoBox sending={sending} box={box} disabled={start.pending} onChange={setBox} />
            <FormFailure failure={asking === 'start' ? null : start.failure} />
            <Button type="submit" className="w-fit" disabled={start.pending || !emailBoxReady(sending, box)}>
              <PendingLabel
                pending={start.pending}
                label={mode === MODE.AtOnce ? t('start') : t('announce')}
                pendingLabel={t('announcing')}
              />
            </Button>
          </form>
        </SettingsCard>
      )}
      {asking === 'start' && (
        <Modal
          title={t('confirmTitle')}
          closeLabel={t('close')}
          onClose={() => {
            setAsking(null)
          }}
        >
          <p className="text-sm">{t('confirmText')}</p>
          <FormFailure failure={start.failure} />
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={start.pending}
              onClick={() => {
                const body = bodyOf()
                if (body !== null) void start.run(body)
              }}
            >
              <PendingLabel pending={start.pending} label={t('confirm')} pendingLabel={t('starting')} />
            </Button>
            <ModalCancel>{t('back')}</ModalCancel>
          </div>
        </Modal>
      )}
      {asking === 'end' && (
        <Modal
          title={scheduled ? t('cancelConfirmTitle') : t('endConfirmTitle')}
          closeLabel={t('close')}
          onClose={() => {
            setAsking(null)
          }}
        >
          <p className="text-sm">{scheduled ? t('cancelConfirmText') : t('endConfirmText')}</p>
          <FormFailure failure={end.failure} />
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={end.pending}
              onClick={() => {
                void end.run({})
              }}
            >
              <PendingLabel
                pending={end.pending}
                label={scheduled ? t('cancelAnnouncement') : t('end')}
                pendingLabel={scheduled ? t('cancelling') : t('ending')}
              />
            </Button>
            <ModalCancel>{t('back')}</ModalCancel>
          </div>
        </Modal>
      )}
    </div>
  )
}
