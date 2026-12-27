import { API_ERROR_CODE } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { FormStatus } from '@/components/account/form-status'
import { PendingLabel } from '@/components/account/pending-label'
import { SubmitButton } from '@/components/account/submit-button'
import { Button } from '@/components/ui/button'
import { NewerSettingsNote } from '@/components/bots/sharing/newer-settings'
import { type BotSave, SAVE_TARGET } from '@/lib/bots/use-bot-save'

/**
 * The end of an editor's form: its buttons, and whether the save was done, or what stopped it. Where the editor shows the draft its one
 * button saves there; beside the live settings of a bot with no draft a second one starts it (task 21.15).
 */
export function SaveBar({
  save,
  refused
}: {
  save: BotSave
  /** The form has fields that are wrong, so nothing was sent. */
  refused: boolean
}): JSX.Element {
  const t = useTranslations('Bots.setup')
  const draft = useTranslations('Bots.draft')
  const { pending, saved, savedTo, failure, editsDraft, canStartDraft, newer } = save
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-2">
        <SubmitButton
          pending={pending}
          label={editsDraft ? draft('saveToDraft') : t('save')}
          pendingLabel={editsDraft ? draft('savingDraft') : t('saving')}
          onPress={save.chooseLive}
        />
        {canStartDraft && (
          <Button
            type="submit"
            variant="outline"
            disabled={pending}
            className="h-auto min-h-9 whitespace-normal"
            data-testid="save-as-draft"
            onClick={save.chooseDraft}
          >
            <PendingLabel pending={pending} label={draft('saveDraft')} pendingLabel={draft('savingDraft')} />
          </Button>
        )}
      </div>
      <FormStatus text={saved ? (savedTo === SAVE_TARGET.Draft ? draft('savedDraft') : t('saved')) : null} />
      <FormFailure failure={refused ? API_ERROR_CODE.ValidationFailed : failure} />
      {newer !== null && <NewerSettingsNote newer={newer} timeZone={save.configuration.timeZone} />}
    </div>
  )
}
