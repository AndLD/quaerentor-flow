import {
  API_ERROR_CODE,
  type Bot,
  type BotConfiguration,
  type BotDraft,
  type SavedBy,
  saveDraftSchema,
  updateBotSchema
} from '@quaerentor/contracts'
import { type RefObject, useEffect, useRef, useState } from 'react'
import { useDraftScope } from '@/components/bots/draft/draft-scope'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import type { Failure } from '@/lib/forms/failure'
import { useApiForm } from '@/lib/forms/use-api-form'
import { forgetTrySettings } from './use-try-settings'

/** Where the next save of an editor goes: a new live version of the bot, or its draft (task 21.15). */
export const SAVE_TARGET = { Live: 'live', Draft: 'draft' } as const
export type SaveTarget = (typeof SAVE_TARGET)[keyof typeof SAVE_TARGET]

/** What another person saved meanwhile, which a refused save shows beside what its author wrote (task 22.4). */
export interface NewerSettings {
  /** Who saved the newer settings, and when. */
  readonly saved: SavedBy | null
  readonly configuration: BotConfiguration
}

export interface BotSave {
  /** The newer settings that made the last save be refused, once they are read; none while the save was not refused for that. */
  readonly newer: NewerSettings | null
  /** The configuration as it was last read or saved, which the next save goes over. */
  readonly configuration: BotConfiguration
  readonly pending: boolean
  readonly saved: boolean
  /** What the last save went to; the text of its "saved" says it. */
  readonly savedTo: SaveTarget
  readonly failure: Failure | null
  /** The editor shows the draft: its one save goes there. */
  readonly editsDraft: boolean
  /** The bot has no draft, so that a second button may start one. */
  readonly canStartDraft: boolean
  /** The user has changed something: what was saved is no longer what the page shows. */
  readonly touch: () => void
  /** Makes the next `save` go to the draft: the button of a draft is pressed before its form is sent. */
  readonly chooseDraft: () => void
  readonly chooseLive: () => void
  readonly save: (configuration: BotConfiguration) => void
}

/**
 * The saving of an editor of a bot: the whole configuration as a new version over the version that the page has read, refused when another
 * tab or device saved meanwhile; or, where the editor shows the draft or its user asks for one, as the draft of the bot (task 21.15). The
 * name is not sent, so that a rename made meanwhile stays.
 */
export function useBotSave(
  bot: Bot,
  {
    onSaved,
    onRefused
  }: { onSaved: (configuration: BotConfiguration) => void; onRefused?: (failure: Failure) => boolean }
): BotSave {
  const router = useRouter()
  const scope = useDraftScope()
  const [api] = useState(() => createApiClient())
  const [{ version, configuration }, setBase] = useState<Pick<Bot, 'version' | 'configuration'>>(bot)
  const [revision, setRevision] = useState<number | undefined>(scope.revision)
  const [saved, setSaved] = useState(false)
  const [savedTo, setSavedTo] = useState<SaveTarget>(SAVE_TARGET.Live)
  const [newer, setNewer] = useState<NewerSettings | null>(null)
  const editsDraft = scope.view === 'draft'
  const target = useRef<SaveTarget>(editsDraft ? SAVE_TARGET.Draft : SAVE_TARGET.Live)

  // Somebody saved meanwhile: what the page wrote stays in its fields, and the newer settings and who saved them are read to be looked at (task 22.4)
  const readNewer = async (): Promise<void> => {
    try {
      const path = { params: { path: { botId: bot.id } } }
      const [read, standing] = await Promise.all([
        api.GET('/bots/{botId}', path),
        api.GET('/bots/{botId}/standing', path)
      ])
      if (read.data !== undefined)
        setNewer({ saved: standing.data?.lastSaved ?? null, configuration: read.data.configuration })
    } catch {
      setNewer(null)
    }
  }
  const refused = (failure: Failure): boolean => {
    if (failure === API_ERROR_CODE.VersionConflict && target.current === SAVE_TARGET.Live) void readNewer()
    return onRefused?.(failure) ?? false
  }

  const live = useApiForm({
    schema: updateBotSchema,
    send: (body) => api.PUT('/bots/{botId}', { params: { path: { botId: bot.id } }, body }),
    onSuccess: (_body, answer) => {
      setBase(answer)
      setNewer(null)
      onSaved(answer.configuration)
      setSaved(true)
      setSavedTo(SAVE_TARGET.Live)
      router.refresh()
    },
    onRefused: refused
  })
  const draft = useApiForm({
    schema: saveDraftSchema,
    send: (body) => api.PUT('/bots/{botId}/draft', { params: { path: { botId: bot.id } }, body }),
    onSuccess: (_body, answer: BotDraft) => {
      if (answer.draft === null) return
      setBase({ version: answer.live.version, configuration: answer.draft.configuration })
      setRevision(answer.draft.revision)
      onSaved(answer.draft.configuration)
      setSaved(true)
      setSavedTo(SAVE_TARGET.Draft)
      // The tests take the draft again where the user chose the live settings for the last one
      forgetTrySettings(bot.id)
      router.refresh()
    },
    onRefused: refused
  })
  const invalid = [...live.invalid, ...draft.invalid]

  return {
    newer,
    configuration,
    pending: live.pending || draft.pending,
    saved,
    savedTo,
    // A configuration that the contract refuses for what the editor does not show
    failure: invalid.length > 0 ? API_ERROR_CODE.ValidationFailed : (live.failure ?? draft.failure),
    editsDraft,
    canStartDraft: !scope.exists,
    touch: () => {
      setSaved(false)
    },
    chooseDraft: () => {
      target.current = SAVE_TARGET.Draft
    },
    chooseLive: () => {
      target.current = editsDraft ? SAVE_TARGET.Draft : SAVE_TARGET.Live
    },
    save: (changed) => {
      setNewer(null)
      if (target.current === SAVE_TARGET.Live) {
        void live.run({ version, configuration: changed })
        return
      }
      // A save of the draft once it exists names its revision, and the first names the live version it was made over
      void draft.run(
        revision === undefined ? { version, configuration: changed } : { revision, configuration: changed }
      )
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
