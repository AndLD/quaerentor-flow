import { API_ERROR_CODE } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { FormStatus } from '@/components/account/form-status'
import { SubmitButton } from '@/components/account/submit-button'
import type { BotSave } from '@/lib/bots/use-bot-save'

/** The end of an editor's form: its button, and whether the save was done, or what stopped it. */
export function SaveBar({
  save: { pending, saved, failure },
  refused
}: {
  save: BotSave
  /** The form has fields that are wrong, so nothing was sent. */
  refused: boolean
}): JSX.Element {
  const t = useTranslations('Bots.setup')
  return (
    <div className="grid gap-2">
      <SubmitButton pending={pending} label={t('save')} pendingLabel={t('saving')} />
      <FormStatus text={saved ? t('saved') : null} />
      <FormFailure failure={refused ? API_ERROR_CODE.ValidationFailed : failure} />
    </div>
  )
}
