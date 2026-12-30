'use client'

import type { FetchingServers, OutsideSource, OutsideSources } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { createApiClient } from '@/lib/api/client'
import { NETWORK_FAILURE } from '@/lib/forms/failure'
import { FetchingServersManager } from './fetching-servers-manager'
import { OutsideFetchersCard } from './outside-fetchers-card'
import { OutsideSourceCard } from './outside-source-card'

/** The outside sources (task 28.5): the sources that have a name, the hosts that were asked, and the fetching servers, as of the moment they were read; a button reads them again. */
export function OutsideSourcesPanel({
  initial,
  timeZone,
  servers = null
}: {
  initial: OutsideSources
  timeZone: string
  /** The fetching servers for an admin who changes them (`fetchers.manage`, task 28.10); none for one who only reads the page. */
  servers?: FetchingServers | null
}): JSX.Element {
  const t = useTranslations('AdminOutsideSources')
  const [api] = useState(() => createApiClient())
  const [shown, setShown] = useState(initial)
  const [reading, setReading] = useState(false)
  const [failed, setFailed] = useState(false)

  const read = async (): Promise<void> => {
    setReading(true)
    setFailed(false)
    try {
      const { data } = await api.GET('/admin/outside-sources')
      if (data === undefined) setFailed(true)
      else setShown(data)
    } catch {
      setFailed(true)
    } finally {
      setReading(false)
    }
  }
  /** A source that an admin changed, in place; the rest of the page is as it was read. */
  const changed = (next: OutsideSource): void => {
    const replace = (rows: readonly OutsideSource[]): OutsideSource[] =>
      rows.map((row) => (row.id === next.id ? next : row))
    setShown((was) => ({ ...was, sources: replace(was.sources), hosts: replace(was.hosts) }))
  }

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          disabled={reading}
          onClick={() => {
            void read()
          }}
        >
          {reading ? t('reading') : t('read')}
        </Button>
        <p className="text-sm text-muted-foreground">{t('reach', { seconds: shown.reachMs / 1000 })}</p>
      </div>
      <FormFailure failure={failed ? NETWORK_FAILURE : null} />
      <SettingsCard title={t('sourcesTitle')} lead={t('sourcesLead')}>
        <div className="grid gap-4">
          {shown.sources.map((source) => (
            <OutsideSourceCard
              key={source.id}
              source={source}
              timeZone={timeZone}
              onChanged={changed}
              onStale={() => void read()}
            />
          ))}
        </div>
      </SettingsCard>
      <SettingsCard title={t('hostsTitle')} lead={t('hostsLead')}>
        {shown.hosts.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('noHosts')}</p>
        ) : (
          <div className="grid gap-4">
            {shown.hosts.map((source) => (
              <OutsideSourceCard
                key={source.id}
                source={source}
                timeZone={timeZone}
                onChanged={changed}
                onStale={() => void read()}
              />
            ))}
          </div>
        )}
        {shown.hostsTotal > shown.hosts.length && (
          <p className="text-sm text-muted-foreground">
            {t('firstOf', { shown: shown.hosts.length, total: shown.hostsTotal })}
          </p>
        )}
      </SettingsCard>
      {servers === null ? (
        <OutsideFetchersCard fetchers={shown.fetchers} timeZone={timeZone} />
      ) : (
        <FetchingServersManager initial={servers} timeZone={timeZone} />
      )}
    </div>
  )
}
