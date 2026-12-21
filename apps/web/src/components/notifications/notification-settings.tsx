'use client'

import {
  type ChooseNotification,
  chooseNotificationSchema,
  type NotificationEventSetting,
  type NotificationGroupSetting,
  type NotificationSettings
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { Checkbox } from '@/components/ui/checkbox'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'

type Channel = 'app' | 'email'

const CHANNELS: readonly Channel[] = ['app', 'email']

/** The state of a group's box: ticked when every event that can be switched is on, mixed when some are. */
function groupState({ events }: NotificationGroupSetting, channel: Channel): boolean | 'indeterminate' {
  const switchable = events.filter(({ locked }) => !locked)
  const on = switchable.filter((event) => event[channel]).length
  if (on === 0) return false
  return on === switchable.length ? true : 'indeterminate'
}

/** What a person chose to be told, by group and by event, in the website and by email apart (task 15.4). */
export function NotificationSettingsForm({ initial }: { initial: NotificationSettings }): JSX.Element {
  const t = useTranslations('NotificationSettings')
  const kinds = useTranslations('Notifications')
  const [api] = useState(() => createApiClient())
  const [settings, setSettings] = useState(initial)
  const form = useApiForm({
    schema: chooseNotificationSchema,
    send: (body) => api.PUT('/notifications/settings', { body }),
    onSuccess: (_, answer) => {
      setSettings(answer)
    }
  })
  const channelName = (channel: Channel): string => t(channel === 'app' ? 'website' : 'email')
  const choose = (choice: ChooseNotification): void => {
    void form.run(choice)
  }

  return (
    <div className="grid gap-4">
      {!settings.emailsSent && (
        <p role="note" className="rounded-lg border p-3 text-sm text-muted-foreground">
          {t('emailsNotSent')}
        </p>
      )}
      <div
        role="presentation"
        className="grid grid-cols-[1fr_4.5rem_4.5rem] gap-x-2 text-sm font-medium text-muted-foreground"
      >
        <span>{t('channels')}</span>
        {CHANNELS.map((channel) => (
          <span key={channel} className="text-center">
            {channelName(channel)}
          </span>
        ))}
      </div>
      {settings.groups.map((group) => (
        <section key={group.group} aria-labelledby={`group-${group.group}`} className="rounded-lg border">
          <div className="grid grid-cols-[1fr_4.5rem_4.5rem] items-center gap-x-2 p-3">
            <h2 id={`group-${group.group}`} className="font-medium">
              {t(`groups.${group.group}`)}
            </h2>
            {CHANNELS.map((channel) => (
              <span key={channel} className="flex justify-center">
                {group.locked ? (
                  <span className="text-center text-xs text-muted-foreground">{t('always')}</span>
                ) : (
                  <Checkbox
                    aria-label={t('groupOn', { group: t(`groups.${group.group}`), channel: channelName(channel) })}
                    checked={groupState(group, channel)}
                    disabled={form.pending}
                    onCheckedChange={(state) => {
                      choose({ scope: 'group', group: group.group, channel, enabled: state === true })
                    }}
                  />
                )}
              </span>
            ))}
          </div>
          <details className="border-t">
            <summary className="cursor-pointer p-3 text-sm text-muted-foreground">
              {t('eventsOf', { count: group.events.length })}
            </summary>
            <ul className="grid gap-2 px-3 pb-3">
              {group.events.map((event) => (
                <EventRow
                  key={event.kind}
                  event={event}
                  title={kinds(`kinds.${event.kind}`)}
                  pending={form.pending}
                  onChoose={(channel, enabled) => {
                    choose({ scope: 'event', kind: event.kind, channel, enabled })
                  }}
                />
              ))}
            </ul>
          </details>
        </section>
      ))}
      <FormFailure failure={form.failure} />
    </div>
  )
}

function EventRow({
  event,
  title,
  pending,
  onChoose
}: {
  event: NotificationEventSetting
  title: string
  pending: boolean
  onChoose: (channel: Channel, enabled: boolean) => void
}): JSX.Element {
  const t = useTranslations('NotificationSettings')
  return (
    <li className="grid grid-cols-[1fr_4.5rem_4.5rem] items-center gap-x-2 text-sm">
      <span>
        {title}
        {event.locked && <span className="ml-2 text-xs text-muted-foreground">{t('always')}</span>}
      </span>
      {CHANNELS.map((channel) => (
        <span key={channel} className="flex justify-center">
          <Checkbox
            aria-label={t('eventOn', { event: title, channel: t(channel === 'app' ? 'website' : 'email') })}
            checked={event[channel]}
            disabled={pending || event.locked}
            onCheckedChange={(state) => {
              onChoose(channel, state === true)
            }}
          />
        </span>
      ))}
    </li>
  )
}
