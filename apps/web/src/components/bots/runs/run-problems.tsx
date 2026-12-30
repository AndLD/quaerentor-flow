import { DIGEST_CHANNEL, type RunProblems } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { SettingsCard } from '@/components/settings/settings-card'

/** What the run went without, each with why: sources that failed, searches left out after all their tries, fixed items left out, footer lines that fell back, channels not live, and readers who did not get the post. */
export function RunProblemsCard({ problems }: { problems: RunProblems }): JSX.Element | null {
  const t = useTranslations('Runs.problems')
  const digest = useTranslations('Bots.channels.digest')
  const named = (channel: string): string => (channel === DIGEST_CHANNEL ? digest('name') : channel)
  const { readers } = problems
  const lines = [
    // Counts alone: no reader is named to whoever reads the page, a guest of the bot included
    ...(readers === undefined
      ? []
      : [
          ...(readers.total > 0 ? [t('readers.reached', { reached: readers.reached, total: readers.total })] : []),
          ...(readers.held === undefined ? [] : [t(`readers.held.${readers.held}`)])
        ]),
    ...(problems.webLeftOut ? [t('web')] : []),
    ...(problems.leftOutOfRussia === undefined ? [] : [t('russia', { count: problems.leftOutOfRussia })]),
    ...problems.failedSources.map(({ source, reason }) => t('source', { source, reason })),
    ...problems.searchesLeftOut.map(({ source, count, reason }) => t('searches', { source, count, reason })),
    ...problems.leftOutItems.map(({ item, reason }) => t('item', { item, reason })),
    ...problems.footerFallbacks.map(({ channel, reason }) => t('footer', { channel, reason })),
    ...problems.channelsLeftOut.map(({ channel, mode }) => t(`left.${mode}`, { channel: named(channel) }))
  ]
  if (lines.length === 0) return null
  return (
    <SettingsCard title={t('title')}>
      <ul className="grid gap-2 text-sm">
        {lines.map((line, index) => (
          <li key={index} className="break-words">
            {line}
          </li>
        ))}
      </ul>
    </SettingsCard>
  )
}
