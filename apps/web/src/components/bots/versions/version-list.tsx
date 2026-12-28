import type { BotVersionSummary, VersionAdmin } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { SettingsCard } from '@/components/settings/settings-card'
import { Link } from '@/i18n/navigation'
import { useZonedTime } from '@/lib/time/use-zoned-time'
import { VersionMaker } from './version-maker'

/**
 * The table of a bot's versions, the newest first (I-204): the number, the day and time, what changed in plain words by the places of the settings, and
 * whether the change was automatic. Each opens to what each place was and is. `versionHref` and `olderHref` are the pages that the table links to, so that the
 * admin area's table of the same bot is this one (`inAdminArea`: an admin's version names the admin, I-205).
 */
export function VersionList({
  page,
  timeZone,
  versionHref,
  olderHref,
  inAdminArea = false
}: {
  page: { versions: readonly (BotVersionSummary & { admin?: VersionAdmin | null })[]; next: number | null }
  timeZone: string
  versionHref: (version: number) => string
  olderHref: (after: number) => string
  inAdminArea?: boolean
}): JSX.Element {
  const t = useTranslations('BotVersions')
  const { time: when } = useZonedTime(timeZone)
  return (
    <SettingsCard title={t('list.title')}>
      <ol className="grid gap-4" data-testid="version-list">
        {page.versions.map((version) => (
          <li
            key={version.version}
            className="grid gap-1 rounded-lg border p-3"
            data-testid={`version-${String(version.version)}`}
          >
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <Link href={versionHref(version.version)} className="font-medium">
                {t('version', { version: version.version })}
              </Link>
              <span className="text-sm text-muted-foreground">{when(version.at)}</span>
            </div>
            <VersionMaker
              maker={version.maker}
              byGuest={version.byGuest}
              admin={version.admin}
              inAdminArea={inAdminArea}
            />
            {version.first ? (
              <p className="text-sm">{t('first')}</p>
            ) : version.unreadable ? (
              <p className="text-sm text-muted-foreground">{t('unreadable')}</p>
            ) : version.areas.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('nothingTold')}</p>
            ) : (
              <p className="text-sm wrap-anywhere">
                {t('changed', { areas: version.areas.map((area) => t(`area.${area}`)).join(', ') })}
              </p>
            )}
          </li>
        ))}
      </ol>
      {page.next !== null && (
        <Link href={olderHref(page.next)} className="tap-line w-fit font-medium underline-offset-4 hover:underline">
          {t('older')}
        </Link>
      )}
    </SettingsCard>
  )
}
