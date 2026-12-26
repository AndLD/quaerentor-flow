'use client'

import { type BotProfile } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { Button } from '@/components/ui/button'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'

/**
 * On the page of a bot's sources (I-199, with the mark Private of I-197): while the bot is in the library and the sources it shows differ from those it
 * uses, the page says that the library still shows the old ones, and has the button that updates the bot there. It is read on the server with the page,
 * which the editor of the sources refreshes after each change.
 */
export function SourcesLibraryNote({ botId, profile }: { botId: string; profile: BotProfile }): JSX.Element | null {
  const t = useTranslations('Bots.library.snapshot')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const [updated, setUpdated] = useState(false)
  const update = useApiForm({
    schema: z.object({}),
    send: () => api.POST('/bots/{botId}/profile/snapshot', { params: { path: { botId } } }),
    onSuccess: () => {
      setUpdated(true)
      router.refresh()
    }
  })
  if (updated || !profile.published || !profile.snapshot.differences.includes('sources')) return null
  return (
    <section className="grid gap-3 rounded-xl border p-4" data-testid="sources-library-note">
      <p className="text-sm">{t('sourcesNote')}</p>
      {profile.snapshot.locked && (
        <p className="text-sm text-muted-foreground" data-testid="sources-update-locked">
          {t('locked')}
        </p>
      )}
      <Button
        type="button"
        className="w-fit"
        disabled={update.pending || profile.snapshot.locked}
        onClick={() => {
          void update.run({})
        }}
      >
        {t('update')}
      </Button>
      <FormFailure failure={update.failure} />
    </section>
  )
}
