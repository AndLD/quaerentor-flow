'use client'

import { type AdminBotSources, SOURCE_KIND } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'

/** The sources of a bot's search, each on or off: a source that is off is not asked in a run. */
export function BotSourcesCard({
  botId,
  read,
  canSwitch
}: {
  botId: string
  read: AdminBotSources
  canSwitch: boolean
}): JSX.Element {
  const t = useTranslations('AdminBotSources')
  const [api] = useState(() => createApiClient())
  const [sources, setSources] = useState(read.sources)
  const [switching, setSwitching] = useState<string | null>(null)
  const switched = useApiForm({
    schema: z.object({ sourceId: z.string(), enabled: z.boolean() }),
    send: ({ sourceId, enabled }) =>
      api.PUT('/admin/bots/{botId}/sources/{sourceId}', {
        params: { path: { botId, sourceId } },
        body: { enabled }
      }),
    onSuccess: (_body, answer) => {
      setSources(answer.sources)
      setSwitching(null)
    },
    onRefused: () => {
      setSwitching(null)
      return false
    }
  })
  return (
    <SettingsCard title={t('title')} lead={t('lead')}>
      {sources.length === 0 ? (
        <p className="text-sm">{t('none')}</p>
      ) : (
        <ul className="grid gap-3">
          {sources.map((source) => {
            const name = t(`kinds.${source.kind}`)
            return (
              <li key={source.id} className="flex flex-wrap items-center justify-between gap-2">
                <span data-selectable className="text-sm">
                  {name}
                  {source.kind === SOURCE_KIND.Rss && `, ${t('feeds', { count: source.feeds })}`}
                  {`: ${source.enabled ? t('on') : t('off')}`}
                </span>
                {canSwitch && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={switched.pending}
                    aria-label={t(source.enabled ? 'switchOffFor' : 'switchOnFor', { name })}
                    onClick={() => {
                      setSwitching(source.id)
                      void switched.run({ sourceId: source.id, enabled: !source.enabled })
                    }}
                  >
                    <PendingLabel
                      pending={switched.pending && switching === source.id}
                      label={t(source.enabled ? 'switchOff' : 'switchOn')}
                      pendingLabel={t('working')}
                    />
                  </Button>
                )}
              </li>
            )
          })}
        </ul>
      )}
      <FormFailure failure={switched.failure} />
    </SettingsCard>
  )
}
