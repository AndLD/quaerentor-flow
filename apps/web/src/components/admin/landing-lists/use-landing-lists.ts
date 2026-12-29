'use client'

import {
  API_ERROR_CODE,
  type LandingSettings,
  type LandingState,
  landingSettingsSchema,
  saveLandingListSchema,
  copyLandingOrderSchema,
  type SiteLanguage
} from '@quaerentor/contracts'
import { useRef, useState } from 'react'
import { createApiClient } from '@/lib/api/client'
import { refreshLandingBots } from '@/lib/bots-library/refresh-landing-bots'
import { type ApiForm, useApiForm } from '@/lib/forms/use-api-form'

/** What both views of the landing page's lists read and do: they hold no data of their own, so a change in one is the other's too. */
export interface LandingLists {
  /** Whether this admin may change the lists (`bots_library.manage`); one who may only read them reads them. */
  readonly canManage: boolean
  readonly state: LandingState
  /** Saves a list whole, in the order given; the answer replaces every list. */
  readonly save: (language: SiteLanguage, botIds: readonly string[]) => Promise<void>
  /** Gives the order of one list to the others. */
  readonly copyOrder: (language: SiteLanguage) => Promise<void>
  readonly saveSettings: (settings: LandingSettings) => Promise<void>
  /** A list that another admin changed since this page read it was read again, as it is now. */
  readonly changedMeanwhile: boolean
  readonly listForm: ApiForm
  readonly copyForm: ApiForm
  readonly settingsForm: ApiForm
  readonly settingsSaved: boolean
}

/** The lists as the API holds them, with the calls that change them; the web server's kept copy of the landing page ends at each change. */
export function useLandingLists(first: LandingState, canManage: boolean): LandingLists {
  const [api] = useState(() => createApiClient())
  const [state, setState] = useState(first)
  const [changedMeanwhile, setChangedMeanwhile] = useState(false)
  const [settingsSaved, setSettingsSaved] = useState(false)
  const target = useRef<SiteLanguage>('uk')

  const adopt = (answer: LandingState): void => {
    setState(answer)
    // The landing page shows a change at once; the kept copy would end by itself in a minute, so a failure is no matter
    void refreshLandingBots().catch(() => false)
  }
  /** A refused save of a list that changed meanwhile: read them all again, and say so. */
  const readAgain = async (): Promise<boolean> => {
    const read = await api.GET('/admin/bots-library/landing')
    if (read.data === undefined) return false
    setState(read.data)
    setChangedMeanwhile(true)
    return true
  }
  const stale = async (failure: string): Promise<boolean> =>
    failure === API_ERROR_CODE.LandingListStale ? readAgain() : false

  const listForm = useApiForm({
    schema: saveLandingListSchema,
    send: (body) =>
      api.PUT('/admin/bots-library/landing/{language}', { params: { path: { language: target.current } }, body }),
    onSuccess: (_body, answer) => {
      setChangedMeanwhile(false)
      adopt(answer)
    },
    onRefused: stale
  })
  const copyForm = useApiForm({
    schema: copyLandingOrderSchema,
    send: (body) =>
      api.POST('/admin/bots-library/landing/{language}/copy', { params: { path: { language: target.current } }, body }),
    onSuccess: (_body, answer) => {
      setChangedMeanwhile(false)
      adopt(answer)
    },
    onRefused: stale
  })
  const settingsForm = useApiForm({
    schema: landingSettingsSchema,
    send: (body) => api.PUT('/admin/bots-library/landing-settings', { body }),
    onSuccess: (_body, answer) => {
      setSettingsSaved(true)
      adopt(answer)
    }
  })

  const versionOf = (language: SiteLanguage): number =>
    state.lists.find((list) => list.language === language)?.version ?? 0
  return {
    canManage,
    state,
    changedMeanwhile,
    listForm,
    copyForm,
    settingsForm,
    settingsSaved,
    save: (language, botIds) => {
      target.current = language
      return listForm.run({ version: versionOf(language), bots: [...botIds] })
    },
    copyOrder: (language) => {
      target.current = language
      return copyForm.run({ version: versionOf(language) })
    },
    saveSettings: (settings) => {
      setSettingsSaved(false)
      return settingsForm.run(settings)
    }
  }
}
