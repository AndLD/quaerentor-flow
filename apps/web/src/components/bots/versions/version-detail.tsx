import { type BotVersionDetail, VERSION_MAKER, type VersionAdmin, type VersionSite } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { SettingsCard } from '@/components/settings/settings-card'
import { Link } from '@/i18n/navigation'
import { useZonedTime } from '@/lib/time/use-zoned-time'
import { AreaChanges } from './area-changes'
import { VersionMaker } from './version-maker'

function Sites({
  title,
  sites,
  runHref
}: {
  title: string
  sites: readonly VersionSite[]
  runHref: ((runId: string) => string) | null
}): JSX.Element | null {
  const t = useTranslations('BotVersions')
  if (sites.length === 0) return null
  return (
    <div className="grid gap-1">
      <h4 className="text-sm font-medium">{title}</h4>
      <ul className="grid list-disc gap-1 ps-5 text-sm">
        {sites.map(({ kind, address, private: isPrivate, runId }) => (
          <li key={`${kind}:${address}`} className="wrap-anywhere" data-selectable>
            {address === '' ? t('privateHidden') : address}
            {isPrivate && address !== '' && <span className="text-muted-foreground"> ({t('private')})</span>}
            {runId !== null && runHref !== null && (
              <>
                {' '}
                <Link href={runHref(runId)} className="underline">
                  {t('sitesRun')}
                </Link>
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

/** One version opened (I-204): who made it, and what each place that it changed was and is. A version made by the service names the sites and the run. In the admin area (`inAdminArea`) the admin who made one is named, and a private source has no address (I-205). */
export function VersionDetail({
  version,
  timeZone,
  versionHref,
  runHref,
  inAdminArea = false
}: {
  version: BotVersionDetail & { admin?: VersionAdmin | null }
  timeZone: string
  versionHref: (version: number) => string
  /** None where the reader may not open runs (the admin area, without the permission to see them). */
  runHref: ((runId: string) => string) | null
  inAdminArea?: boolean
}): JSX.Element {
  const t = useTranslations('BotVersions')
  const { time: when } = useZonedTime(timeZone)
  const { sites } = version
  const sitesChanged = sites.added.length > 0 || sites.removed.length > 0
  return (
    <>
      <SettingsCard title={t('version', { version: version.version })} lead={when(version.at)}>
        <VersionMaker maker={version.maker} byGuest={version.byGuest} admin={version.admin} inAdminArea={inAdminArea} />
        {version.maker === VERSION_MAKER.Service && <p className="text-sm">{t('automaticLead')}</p>}
        {version.first && <p className="text-sm">{t('detailFirst')}</p>}
        {version.unreadable && <p className="text-sm text-muted-foreground">{t('unreadable')}</p>}
        {!version.first && !version.unreadable && version.changes.length === 0 && !sitesChanged && (
          <p className="text-sm text-muted-foreground">{t('nothingTold')}</p>
        )}
        {version.previous !== null && (
          <Link href={versionHref(version.previous)} className="tap-line w-fit underline-offset-4 hover:underline">
            {t('previous', { version: version.previous })}
          </Link>
        )}
      </SettingsCard>
      {version.changes.length > 0 && <AreaChanges changes={version.changes} />}
      {!sites.known && !version.first && <p className="text-sm text-muted-foreground">{t('sitesUnknown')}</p>}
      {sitesChanged && (
        <SettingsCard title={t('sitesTitle')}>
          <Sites title={t('sitesAdded')} sites={sites.added} runHref={runHref} />
          <Sites title={t('sitesRemoved')} sites={sites.removed} runHref={runHref} />
        </SettingsCard>
      )}
    </>
  )
}
