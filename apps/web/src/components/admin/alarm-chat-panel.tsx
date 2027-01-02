'use client'

import {
  ALARM_KINDS,
  ALARM_SEVERITY,
  ALARM_SUBJECT,
  type AlarmSubject,
  type AlarmSwitch,
  alarmKindOf,
  setAlarmSwitchSchema
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useId, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { useZonedTime } from '@/lib/time/use-zoned-time'

/** The colour of a kind's severity, with its word beside it, so that the colour alone says nothing. */
const SEVERITY_STYLE = {
  [ALARM_SEVERITY.Red]: 'bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200',
  [ALARM_SEVERITY.Yellow]: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
  [ALARM_SEVERITY.Blue]: 'bg-blue-100 text-blue-900 dark:bg-blue-950 dark:text-blue-200'
} as const

/** The lasting anchors of the cards, which the header's search leads to (I-246): in English and the same in every language. */
const SUBJECT_ANCHOR = {
  [ALARM_SUBJECT.People]: 'subject-people',
  [ALARM_SUBJECT.Bots]: 'subject-bots',
  [ALARM_SUBJECT.Keys]: 'subject-keys',
  [ALARM_SUBJECT.Capacity]: 'subject-capacity',
  [ALARM_SUBJECT.Server]: 'subject-server',
  [ALARM_SUBJECT.Deployment]: 'subject-deployment',
  [ALARM_SUBJECT.Website]: 'subject-website',
  [ALARM_SUBJECT.Support]: 'subject-support'
} as const satisfies Record<AlarmSubject, string>

/**
 * The alarm chat (I-245): every kind of message that goes to the admins' chat, grouped by what it is about, each with what it tells, its severity, who sends
 * it, its switch, and who changed the switch last and when. A switch holds the kind's beginning, its reminder and its end together, for the chat alone.
 */
export function AlarmChatPanel({
  initial,
  timeZone
}: {
  initial: readonly AlarmSwitch[]
  timeZone: string
}): JSX.Element {
  const t = useTranslations('AdminAlarmChat')
  const [switches, setSwitches] = useState(initial)
  const changed = (switched: AlarmSwitch): void => {
    setSwitches((current) => current.map((each) => (each.kind === switched.kind ? switched : each)))
  }
  const off = switches.filter(({ enabled }) => !enabled).length
  return (
    <div className="grid gap-6">
      <p data-testid="alarm-chat-summary" role="status" className="text-sm text-muted-foreground">
        {off === 0 ? t('allOn') : t('someOff', { count: off })}
      </p>
      {Object.values(ALARM_SUBJECT).map((subject) => {
        const kinds = ALARM_KINDS.filter((kind) => kind.subject === subject)
        if (kinds.length === 0) return null
        return (
          <SettingsCard key={subject} title={t(`subjects.${subject}`)} id={SUBJECT_ANCHOR[subject]}>
            <ul className="grid gap-4">
              {kinds.map(({ id }) => (
                <KindRow
                  key={id}
                  current={switches.find(({ kind }) => kind === id)}
                  kind={id}
                  timeZone={timeZone}
                  onChanged={changed}
                />
              ))}
            </ul>
          </SettingsCard>
        )
      })}
    </div>
  )
}

/** One kind: its words, its switch, and the question that a red kind asks before it is switched off. */
function KindRow({
  kind,
  current,
  timeZone,
  onChanged
}: {
  kind: AlarmSwitch['kind']
  current: AlarmSwitch | undefined
  timeZone: string
  onChanged: (switched: AlarmSwitch) => void
}): JSX.Element {
  const t = useTranslations('AdminAlarmChat')
  const { time } = useZonedTime(timeZone)
  const [api] = useState(() => createApiClient())
  const [asking, setAsking] = useState(false)
  const switchId = useId()
  const textId = useId()
  const entry = alarmKindOf(kind)
  const enabled = current?.enabled ?? true
  const form = useApiForm({
    schema: setAlarmSwitchSchema,
    send: (body) => api.PUT('/admin/alarm-switches/{kind}', { params: { path: { kind } }, body }),
    onSuccess: (_body, switched) => {
      setAsking(false)
      onChanged(switched)
    }
  })
  const change = (next: boolean): void => {
    // What would go unheard when a red kind is off is said first
    if (!next && entry.severity === ALARM_SEVERITY.Red) {
      setAsking(true)
      return
    }
    void form.run({ enabled: next })
  }
  return (
    <li data-testid={`alarm-kind-${kind}`} className="grid gap-2 border-b pb-4 last:border-b-0 last:pb-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid min-w-0 flex-1 gap-1">
          <p className="font-medium wrap-anywhere" id={textId}>
            {t(`kinds.${kind}.name`)}
          </p>
          <p className="text-sm text-muted-foreground wrap-anywhere">{t(`kinds.${kind}.tells`)}</p>
          <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className={`rounded px-1.5 py-0.5 font-medium ${SEVERITY_STYLE[entry.severity]}`}>
              {t(`severities.${entry.severity}`)}
            </span>
            <span>{t(`senders.${entry.sender}`)}</span>
            <span>{entry.ends ? t('hasEnd') : t('noEnd')}</span>
          </p>
          <p data-testid={`alarm-kind-${kind}-changed`} className="text-xs text-muted-foreground wrap-anywhere">
            {current?.changedAt == null
              ? t('neverChanged')
              : t('changed', { who: current.changedBy ?? t('someone'), when: time(current.changedAt) })}
          </p>
        </div>
        <label htmlFor={switchId} className="flex items-center gap-2 text-sm">
          <input
            id={switchId}
            type="checkbox"
            role="switch"
            className="size-5 accent-primary"
            checked={enabled}
            disabled={form.pending}
            aria-describedby={textId}
            onChange={(event) => {
              change(event.target.checked)
            }}
          />
          {enabled ? t('on') : t('off')}
        </label>
      </div>
      {asking && (
        <div
          role="alertdialog"
          aria-label={t('confirmTitle', { name: t(`kinds.${kind}.name`) })}
          className="grid gap-2"
        >
          <p className="text-sm">{t('confirmText', { tells: t(`kinds.${kind}.tells`) })}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="destructive"
              disabled={form.pending}
              onClick={() => {
                void form.run({ enabled: false })
              }}
            >
              <PendingLabel pending={form.pending} label={t('confirm')} pendingLabel={t('switching')} />
            </Button>
            <Button
              variant="outline"
              disabled={form.pending}
              onClick={() => {
                setAsking(false)
              }}
            >
              {t('cancel')}
            </Button>
          </div>
        </div>
      )}
      <FormFailure failure={form.failure} />
    </li>
  )
}
