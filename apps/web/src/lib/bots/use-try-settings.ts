import { TRY_SETTINGS, type TrySettings } from '@quaerentor/contracts'
import { useSyncExternalStore } from 'react'

const key = (botId: string): string => `try-settings:${botId}`

const listeners = new Set<() => void>()

const readChoice = (botId: string): TrySettings => {
  try {
    return window.localStorage.getItem(key(botId)) === TRY_SETTINGS.Live ? TRY_SETTINGS.Live : TRY_SETTINGS.Draft
  } catch {
    return TRY_SETTINGS.Draft
  }
}

/** Forgets that the user chose the live settings for the tests of a bot: a new draft is tested by default again. */
export function forgetTrySettings(botId: string): void {
  try {
    window.localStorage.removeItem(key(botId))
  } catch {
    // A browser that keeps nothing tests the draft, as it does by default
  }
  for (const listener of listeners) listener()
}

/**
 * Which settings the tests of a bot take where it has a draft (task 21.15): the draft, unless the user chose the live ones on this device.
 * What a request sends is only the live choice: a bot with a draft takes it by default, and one with none has only the live settings.
 */
export function useTrySettings(botId: string): {
  readonly settings: TrySettings
  readonly choose: (settings: TrySettings) => void
  /** The body part of a request that starts a test. */
  readonly body: { readonly settings?: TrySettings }
} {
  const settings = useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => readChoice(botId),
    () => TRY_SETTINGS.Draft
  )
  return {
    settings,
    choose: (next) => {
      try {
        if (next === TRY_SETTINGS.Live) window.localStorage.setItem(key(botId), next)
        else window.localStorage.removeItem(key(botId))
      } catch {
        // A browser that keeps nothing keeps the choice for this page only: the next page tests the draft again
      }
      for (const listener of listeners) listener()
    },
    body: settings === TRY_SETTINGS.Live ? { settings } : {}
  }
}
