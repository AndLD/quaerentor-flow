'use client'

import { type Bot, SETUP_STEP, type TestMode, updateAccountSchema } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { editorPath } from '@/lib/bots/bot-editors'
import { guidePath, WHERE_STEP } from '@/lib/guide/steps'
import { markSetup } from '@/lib/setup/mark'
import { QuickChangeForm } from './quick-change-form'

const BUTTON = 'h-auto min-h-9 whitespace-normal'

/**
 * Under a test post: is it what the user needs? Change it and try again, or prepare the bot for real work (task 21.5). A run with no post
 * opens the change at once, so that it is no dead end.
 */
export function NextStepCard({ bot, mode, empty }: { bot: Bot; mode: TestMode; empty: boolean }): JSX.Element {
  const t = useTranslations('Test.next')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const [changes, setChanges] = useState(empty)
  const real = useApiForm({
    schema: updateAccountSchema,
    send: (body) => api.PATCH('/account', { body }),
    onSuccess: () => {
      router.push(guidePath(WHERE_STEP, bot.id))
      router.refresh()
    }
  })

  return (
    <SettingsCard title={empty ? t('emptyTitle') : t('title')} lead={empty ? t('emptyLead') : t('lead')}>
      <div className="flex flex-wrap gap-2">
        {!changes && (
          <Button
            variant="outline"
            className={BUTTON}
            onClick={() => {
              setChanges(true)
            }}
          >
            {t('changeIt')}
          </Button>
        )}
        <Button
          variant="outline"
          className={BUTTON}
          onClick={() => {
            router.push(editorPath(bot.id, 'channels'))
          }}
        >
          {t('digest')}
        </Button>
        <Button
          className={BUTTON}
          disabled={real.pending}
          onClick={() => {
            markSetup(SETUP_STEP.RealWorkChosen)
            void real.run({ onboardingDone: true })
          }}
        >
          <PendingLabel pending={real.pending} label={t('real')} pendingLabel={t('working')} />
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">{t('realGives')}</p>
      <p className="text-sm text-muted-foreground">{t('digestGives')}</p>
      {changes && <QuickChangeForm bot={bot} mode={mode} />}
      <FormFailure failure={real.failure} />
    </SettingsCard>
  )
}
