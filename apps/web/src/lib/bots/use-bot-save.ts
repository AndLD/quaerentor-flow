import { API_ERROR_CODE, type Bot, type BotConfiguration, updateBotSchema } from '@quaerentor/contracts'
import { type RefObject, useEffect, useRef, useState } from 'react'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import type { Failure } from '@/lib/forms/failure'
import { useApiForm } from '@/lib/forms/use-api-form'

export interface BotSave {
  /** The configuration as it was last read or saved, which the next save goes over. */
  readonly configuration: BotConfiguration
  readonly pending: boolean
  readonly saved: boolean
  readonly failure: Failure | null
  /** The user has changed something: what was saved is no longer what the page shows. */
  readonly touch: () => void
  readonly save: (configuration: BotConfiguration) => void
}

/**
 * The saving of an editor of a bot: the whole configuration as a new version over the version that the page has read, refused when another
 * tab or device saved meanwhile. The name is not sent, so that a rename made meanwhile stays.
 */
export function useBotSave(
  bot: Bot,
  {
    onSaved,
    onRefused
  }: { onSaved: (configuration: BotConfiguration) => void; onRefused?: (failure: Failure) => boolean }
): BotSave {
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const [{ version, configuration }, setBase] = useState<Pick<Bot, 'version' | 'configuration'>>(bot)
  const [saved, setSaved] = useState(false)

  const form = useApiForm({
    schema: updateBotSchema,
    send: (body) => api.PUT('/bots/{botId}', { params: { path: { botId: bot.id } }, body }),
    onSuccess: (_body, answer) => {
      setBase(answer)
      onSaved(answer.configuration)
      setSaved(true)
      router.refresh()
    },
    onRefused: (failure) => onRefused?.(failure) ?? false
  })

  return {
    configuration,
    pending: form.pending,
    saved,
    // A configuration that the contract refuses for what the editor does not show
    failure: form.invalid.length > 0 ? API_ERROR_CODE.ValidationFailed : form.failure,
    touch: () => {
      setSaved(false)
    },
    save: (changed) => {
      void form.run({ version, configuration: changed })
    }
  }
}

/** The form whose first wrong field takes the focus after each refused save: the editors are long. */
export function useProblemFocus(problems: object): RefObject<HTMLFormElement | null> {
  const formRef = useRef<HTMLFormElement>(null)
  useEffect(() => {
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  }, [problems])
  return formRef
}
