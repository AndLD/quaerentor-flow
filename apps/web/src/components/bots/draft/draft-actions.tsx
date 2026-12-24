'use client'

import { API_ERROR_CODE } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { FormStatus } from '@/components/account/form-status'
import { PendingLabel } from '@/components/account/pending-label'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { forgetTrySettings } from '@/lib/bots/use-try-settings'
import { useApiForm } from '@/lib/forms/use-api-form'

const NOTHING = z.object({})

/**
 * Publishing or discarding the draft (task 21.15). Publishing writes over live settings that changed meanwhile only when the user sees them
 * and says so; discarding asks once.
 */
export function DraftActions({
  botId,
  revision,
  behind
}: {
  botId: string
  revision: number
  /** The live settings were saved after the draft was made: the button says it writes over them. */
  behind: boolean
}): JSX.Element {
  const t = useTranslations('Bots.draft')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const [asked, setAsked] = useState(false)
  const [published, setPublished] = useState(false)
  const params = { params: { path: { botId } } }

  const publish = useApiForm({
    schema: NOTHING,
    send: () =>
      api.POST('/bots/{botId}/draft/publish', { ...params, body: { revision, ...(behind && { overwrite: true }) } }),
    onSuccess: () => {
      setPublished(true)
      forgetTrySettings(botId)
      router.refresh()
    },
    // A draft that moved on, or live settings saved since the page was read, are told by the failure; the page shows what changed
    onRefused: (failure) => {
      if (failure !== API_ERROR_CODE.DraftBehind && failure !== API_ERROR_CODE.DraftStale) return false
      router.refresh()
      return false
    }
  })
  const discard = useApiForm({
    schema: NOTHING,
    send: () => api.DELETE('/bots/{botId}/draft', params),
    onSuccess: () => {
      forgetTrySettings(botId)
      router.refresh()
    }
  })

  return (
    <SettingsCard title={t('publish')} lead={t('publishHint')}>
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={publish.pending || discard.pending}
          data-testid="publish-draft"
          onClick={() => {
            setPublished(false)
            void publish.run({})
          }}
        >
          <PendingLabel
            pending={publish.pending}
            label={behind ? t('publishAnyway') : t('publish')}
            pendingLabel={t('publishing')}
          />
        </Button>
        {!asked && (
          <Button
            variant="outline"
            disabled={publish.pending || discard.pending}
            data-testid="discard-draft"
            onClick={() => {
              setAsked(true)
            }}
          >
            {t('discard')}
          </Button>
        )}
      </div>
      {asked && (
        <div role="alertdialog" aria-label={t('discard')} className="grid gap-2 rounded-md border p-3 text-sm">
          <p>{t('discardAsk')}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="destructive"
              disabled={discard.pending}
              data-testid="confirm-discard"
              onClick={() => void discard.run({})}
            >
              <PendingLabel pending={discard.pending} label={t('discardYes')} pendingLabel={t('discarding')} />
            </Button>
            <Button
              variant="outline"
              disabled={discard.pending}
              onClick={() => {
                setAsked(false)
              }}
            >
              {t('discardNo')}
            </Button>
          </div>
        </div>
      )}
      <FormStatus text={published ? t('published') : null} />
      <FormFailure failure={publish.failure ?? discard.failure} />
    </SettingsCard>
  )
}
