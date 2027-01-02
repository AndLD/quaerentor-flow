'use client'

import { INCIDENT_SEVERITY, setIncidentSeveritySchema, type SupportIncident } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { SelectField } from '@/components/account/select-field'
import { SubmitButton } from '@/components/account/submit-button'
import { SettingsCard } from '@/components/settings/settings-card'
import { Link } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { useZonedTime } from '@/lib/time/use-zoned-time'
import { SeverityBadge } from './severity-badge'

/**
 * One incident for the admins (task 18.4): its counter and times, the link to its event at Sentry, the users and bots it hit, and the severity, which an admin
 * with `support.manage` may change by hand (the rules leave it alone then, and no language model ever sets it).
 */
export function SupportIncidentPanel({
  incident: first,
  sentryUrl,
  canManage,
  timeZone
}: {
  incident: SupportIncident
  /** The search of its event in Sentry, or nothing while Sentry is off. */
  sentryUrl: string | null
  canManage: boolean
  timeZone: string
}): JSX.Element {
  const t = useTranslations('AdminSupport')
  const { time } = useZonedTime(timeZone)
  const [api] = useState(() => createApiClient())
  const [incident, setIncident] = useState(first)
  const [severity, setSeverity] = useState<string>(first.severity)
  const incidentId = incident.id
  const form = useApiForm({
    schema: setIncidentSeveritySchema,
    send: (body) =>
      api.PUT('/admin/support/incidents/{incidentId}/severity', { params: { path: { incidentId } }, body }),
    onSuccess: (_body, answer) => {
      setIncident(answer)
    }
  })
  return (
    <div className="grid gap-6">
      <SettingsCard title={`${t(`source.${incident.source}`)} · ${incident.kind}`} selectable>
        <p data-selectable className="text-sm text-muted-foreground wrap-anywhere">
          {incident.place}
        </p>
        <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <SeverityBadge severity={incident.severity} />
          <span>{t(`incidentStatus.${incident.status}`)}</span>
          <span data-testid="incident-severity-origin">
            {t(incident.severityByHand ? 'incident.byHand' : 'incident.byRules')}
          </span>
        </p>
        <dl className="grid gap-2 text-sm sm:grid-cols-[auto_1fr] sm:gap-x-4">
          <dt className="text-muted-foreground">{t('incident.count')}</dt>
          <dd>{incident.count}</dd>
          <dt className="text-muted-foreground">{t('incident.first')}</dt>
          <dd>
            <time dateTime={incident.firstAt}>{time(incident.firstAt)}</time>
          </dd>
          <dt className="text-muted-foreground">{t('incident.last')}</dt>
          <dd>
            <time dateTime={incident.lastAt}>{time(incident.lastAt)}</time>
          </dd>
          {incident.closedAt !== null && (
            <>
              <dt className="text-muted-foreground">{t('incident.closed')}</dt>
              <dd>
                <time dateTime={incident.closedAt}>{time(incident.closedAt)}</time>
              </dd>
            </>
          )}
          <dt className="text-muted-foreground">{t('incident.sentry')}</dt>
          <dd className="wrap-anywhere">
            {sentryUrl === null ? (
              t('incident.sentryNone')
            ) : (
              <a
                href={sentryUrl}
                target="_blank"
                rel="noreferrer"
                className="tap-line underline underline-offset-4"
                data-testid="incident-sentry"
              >
                {t('incident.sentryOpen')}
              </a>
            )}
          </dd>
        </dl>
      </SettingsCard>
      {canManage && (
        <SettingsCard title={t('incident.severityTitle')} lead={t('incident.severityLead')}>
          <form
            noValidate
            className="grid gap-3"
            onSubmit={(event) => {
              event.preventDefault()
              void form.run({ severity })
            }}
          >
            <SelectField
              name="severity"
              label={t('severityLabel')}
              value={severity}
              onChange={(event) => {
                setSeverity(event.target.value)
              }}
            >
              {Object.values(INCIDENT_SEVERITY).map((each) => (
                <option key={each} value={each}>
                  {t(`severity.${each}`)}
                </option>
              ))}
            </SelectField>
            <SubmitButton
              pending={form.pending}
              label={t('incident.severitySave')}
              pendingLabel={t('incident.severitySaving')}
            />
            <FormFailure failure={form.failure} />
          </form>
        </SettingsCard>
      )}
      <SettingsCard title={t('incident.reachTitle')} lead={t('incident.reachLead')}>
        {incident.reach.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('incident.reachNone')}</p>
        ) : (
          <ul data-testid="incident-reach" className="grid gap-2">
            {incident.reach.map(({ user, bot, lastAt }) => (
              <li key={`${user.id}:${bot?.id ?? ''}`} className="min-w-0 rounded-md border p-3 text-sm">
                <Link href={`/admin/users/${user.id}`} className="tap-line underline underline-offset-4 wrap-anywhere">
                  {user.email ?? user.id}
                </Link>
                {' · '}
                {bot === null ? (
                  t('incident.noBot')
                ) : (
                  <Link href={`/admin/bots/${bot.id}`} className="tap-line underline underline-offset-4 wrap-anywhere">
                    {bot.name}
                  </Link>
                )}
                {' · '}
                <time dateTime={lastAt}>{time(lastAt)}</time>
              </li>
            ))}
          </ul>
        )}
      </SettingsCard>
    </div>
  )
}
