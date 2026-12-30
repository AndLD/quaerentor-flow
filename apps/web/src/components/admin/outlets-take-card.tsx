'use client'

import { type OutletSettings, outletSettingsSchema } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { CheckField } from '@/components/account/check-field'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'

/**
 * The service's one switch of the bots' taking of new sources (28.8), above the outlets: on at first. Off, no bot takes a new site and none has the feed of a
 * site searched, whatever its own checkbox says; what a bot has stays and is read, and its own choice is kept. Changed with `outlets.manage`, and told in the
 * audit log.
 */
export function OutletsTakeCard({
  settings,
  canManage
}: {
  settings: OutletSettings
  canManage: boolean
}): JSX.Element {
  const t = useTranslations('AdminSearch.take')
  const [api] = useState(() => createApiClient())
  const [saved, setSaved] = useState(settings.botsTakeSources)
  const [on, setOn] = useState(settings.botsTakeSources)
  const [done, setDone] = useState(false)
  const form = useApiForm({
    schema: outletSettingsSchema,
    send: (body) => api.PUT('/admin/outlet-settings', { body }),
    onSuccess: (_body, answer) => {
      setSaved(answer.botsTakeSources)
      setOn(answer.botsTakeSources)
      setDone(true)
    }
  })
  return (
    <SettingsCard title={t('title')} lead={t('lead')} id="take-sources">
      <p className="text-sm font-medium" data-testid="take-state">
        {saved ? t('isOn') : t('isOff')}
      </p>
      {canManage && (
        <form
          noValidate
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault()
            setDone(false)
            void form.run({ botsTakeSources: on })
          }}
        >
          <CheckField
            label={t('label')}
            checked={on}
            onChange={(checked) => {
              setOn(checked)
              setDone(false)
            }}
          />
          <p className="text-sm text-muted-foreground">{t('offReason')}</p>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" disabled={form.pending || on === saved} className="w-fit">
              <PendingLabel pending={form.pending} label={t('save')} pendingLabel={t('saving')} />
            </Button>
            {done && (
              <p role="status" className="text-sm">
                {t('saved')}
              </p>
            )}
          </div>
          <FormFailure failure={form.failure} />
        </form>
      )}
    </SettingsCard>
  )
}
