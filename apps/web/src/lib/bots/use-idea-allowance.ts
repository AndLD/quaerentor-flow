import type { IdeaAllowance } from '@quaerentor/contracts'
import { useCallback, useState, useSyncExternalStore } from 'react'
import { createApiClient } from '@/lib/api/client'

const MINUTE_MS = 60_000

const everyMinute = (onChange: () => void): (() => void) => {
  const timer = setInterval(onChange, MINUTE_MS)
  return () => {
    clearInterval(timer)
  }
}

/** The time in whole minutes, so that the hours to a reset move with the clock; the server's reading stands where the page is made and hydrated. */
export function useMinuteClock(readAt: string): number {
  return useSyncExternalStore(
    everyMinute,
    () => Math.floor(new Date().getTime() / MINUTE_MS) * MINUTE_MS,
    () => Math.floor(new Date(readAt).getTime() / MINUTE_MS) * MINUTE_MS
  )
}

export interface IdeaAllowanceState {
  readonly allowance: IdeaAllowance
  /** Reads it again: right after each press, with no reload. A failed read leaves what was shown. */
  readonly refresh: () => Promise<void>
}

/** The suggestions left, as the page was made with them and as they are after each request. */
export function useIdeaAllowance(initial: IdeaAllowance): IdeaAllowanceState {
  const [api] = useState(() => createApiClient())
  const [allowance, setAllowance] = useState(initial)
  const refresh = useCallback(async (): Promise<void> => {
    try {
      const { data } = await api.GET('/bot-ideas/allowance')
      if (data !== undefined) setAllowance(data)
    } catch {
      // The line stays as it was; the next request reads it again
    }
  }, [api])
  return { allowance, refresh }
}
