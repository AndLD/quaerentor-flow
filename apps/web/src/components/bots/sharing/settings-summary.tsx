import type { BotConfiguration } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'

/**
 * The settings of a bot as plain text, area by area, for a reader who looks at what somebody else saved beside what they wrote (task 22.4): the topics with their
 * queries, what is left out, when it runs, the limits and the texts of the post. Nothing here is a field or a button.
 */
export function SettingsSummary({ configuration }: { configuration: BotConfiguration }): JSX.Element {
  const t = useTranslations('Sharing.newer.settings')
  const rows: readonly { readonly label: string; readonly value: string }[] = [
    { label: t('description'), value: configuration.description },
    {
      label: t('topics'),
      value: configuration.topics
        .map((topic) => {
          const queries = configuration.include
            .filter(({ topicId }) => topicId === topic.id)
            .flatMap((each) => each.queries)
          return queries.length === 0 ? topic.name : `${topic.name} (${queries.join('; ')})`
        })
        .join('\n')
    },
    {
      label: t('exclude'),
      value: configuration.exclude.map(({ group, words }) => `${group}: ${words.join(', ')}`).join('\n') || '—'
    },
    { label: t('tags'), value: configuration.tags.join(', ') || '—' },
    {
      label: t('schedule'),
      value: t('scheduleValue', {
        times: configuration.schedule.times.join(', '),
        zone: configuration.timeZone,
        lookBack: configuration.lookBackHours,
        limit: configuration.itemLimit
      })
    },
    {
      label: t('retention'),
      value: configuration.retention.enabled
        ? t('retentionDays', { days: configuration.retention.days })
        : t('retentionOff')
    },
    { label: t('review'), value: t(configuration.reviewBeforePublishing ? 'reviewOn' : 'reviewOff') },
    {
      label: t('post'),
      value:
        configuration.destinations
          .map(({ channel, template }) => `${channel}: ${template.header.text} / ${template.item.text}`)
          .join('\n') || '—'
    }
  ]
  return (
    <dl className="grid gap-3 text-sm" data-testid="newer-settings">
      {rows.map(({ label, value }) => (
        <div key={label} className="grid gap-0.5">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="break-words whitespace-pre-line" data-selectable>
            {value}
          </dd>
        </div>
      ))}
    </dl>
  )
}
