import type { AutomaticSources } from '@quaerentor/contracts'
import { useFormatter, useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { SettingsCard } from '@/components/settings/settings-card'
import { Link } from '@/i18n/navigation'

/**
 * Where a bot's changes are told, as far as its sources go (I-202): the versions that the service made by itself because the runs found sites, or lost them
 * with a run that an admin erased, newest first, with the names of the sites and the run that found them. Nothing while there is none.
 */
export function AutomaticSourcesCard({
  botId,
  automatic,
  timeZone
}: {
  botId: string
  automatic: AutomaticSources
  /** The time zone of the bot, in which the moments are told. */
  timeZone: string
}): JSX.Element | null {
  const t = useTranslations('Bots.automaticSources')
  const format = useFormatter()
  if (automatic.changes.length === 0) return null
  return (
    <SettingsCard title={t('title')} lead={t('lead')}>
      <ul className="grid gap-3 text-sm" data-testid="automatic-sources">
        {automatic.changes.map(({ version, at, added, removed }) => {
          const runIds = [...new Set(added.flatMap(({ runId }) => (runId === null ? [] : [runId])))]
          return (
            <li key={version} className="grid gap-1 rounded-lg border p-3">
              <p className="text-muted-foreground">
                {t('version', {
                  version,
                  date: format.dateTime(new Date(at), { dateStyle: 'medium', timeStyle: 'short', timeZone })
                })}
              </p>
              {added.length > 0 && (
                <p className="wrap-anywhere">
                  {t('added', { count: added.length, sites: added.map(({ address }) => address).join(', ') })}
                </p>
              )}
              {removed.length > 0 && (
                <p className="wrap-anywhere">
                  {t('removed', { count: removed.length, sites: removed.map(({ address }) => address).join(', ') })}
                </p>
              )}
              {runIds.map((runId) => (
                <Link key={runId} href={`/app/bots/${botId}/runs/${runId}`} className="w-fit underline">
                  {t('run')}
                </Link>
              ))}
            </li>
          )
        })}
      </ul>
    </SettingsCard>
  )
}
