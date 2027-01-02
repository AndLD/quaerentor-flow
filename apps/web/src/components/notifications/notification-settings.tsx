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

type Channel = 'app' | 'email' | 'telegram'

const CHANNELS: readonly Channel[] = ['app', 'email', 'telegram']

/** The columns of the page: the words, then one narrow column for each channel. */
const COLUMNS = 'grid-cols-[minmax(0,1fr)_repeat(3,3.75rem)]'

const CHANNEL_WORD = { app: 'website', email: 'email', telegram: 'telegram' } as const satisfies Record<Channel, string>

/** The state of a group's box: ticked when every event that can be switched, and that the channel carries, is on, mixed when some are. */
function groupState({ events }: NotificationGroupSetting, channel: Channel): boolean | 'indeterminate' {
  const switchable = events.filter((event) => !event.locked && event[channel] !== null)
  const on = switchable.filter((event) => event[channel] === true).length
  if (on === 0) return false
  return on === switchable.length ? true : 'indeterminate'
}

/** What a person chose to be told, by group and by event, in the website, by email and in Telegram apart (task 15.4, I-143). */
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
  const channelName = (channel: Channel): string => t(CHANNEL_WORD[channel])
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
      <div role="presentation" className={`grid ${COLUMNS} gap-x-2 text-sm font-medium text-muted-foreground`}>
        <span>{t('channels')}</span>
        {CHANNELS.map((channel) => (
          <span key={channel} className="text-center text-xs break-words">
            {channelName(channel)}
          </span>
        ))}
      </div>
      {settings.groups.map((group) => (
        <section key={group.group} aria-labelledby={`group-${group.group}`} className="rounded-lg border">
          <div className={`grid ${COLUMNS} items-center gap-x-2 p-3`}>
            <h2 id={`group-${group.group}`} className="font-medium break-words hyphens-auto">
              {t(`groups.${group.group}`)}
            </h2>
            {CHANNELS.map((channel) => (
              <span key={channel} className="flex justify-center">
                {group[channel] === null ? (
                  <span aria-hidden="true" className="text-muted-foreground">
                    —
                  </span>
                ) : group.locked ? (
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
    <li className={`grid ${COLUMNS} items-center gap-x-2 text-sm`}>
      <span className="break-words hyphens-auto">
        {title} {event.locked && <span className="text-xs text-muted-foreground">{t('always')}</span>}
        {event.emailOff && <span className="block text-xs text-muted-foreground">{t('emailOff')}</span>}
      </span>
      {CHANNELS.map((channel) => (
        <span key={channel} className="flex justify-center">
          {event[channel] === null ? (
            <span aria-hidden="true" className="text-muted-foreground">
              —
            </span>
          ) : (
            <Checkbox
              aria-label={t('eventOn', { event: title, channel: t(CHANNEL_WORD[channel]) })}
              checked={event[channel]}
              disabled={pending || event.locked}
              onCheckedChange={(state) => {
                onChoose(channel, state === true)
              }}
            />
          )}
        </span>
      ))}
    </li>
  )
}
