'use client'

import type { UserTelegramBots } from '@quaerentor/contracts'
import { useCallback, useEffect, useState } from 'react'
import { createApiClient } from '@/lib/api/client'

/** How often the page asks whether a bot made in Telegram has come. */
const ASK_MS = 3000
/** How long the page waits for a new bot before it asks whether it worked: an old app of Telegram does nothing with the link. */
export const NOTHING_HAPPENED_MS = 2 * 60_000

export interface TelegramBotsOfPage {
  /** The bots as last read; nothing before the first answer. */
  readonly state: UserTelegramBots | undefined
  /** The page waits for a bot made in Telegram. */
  readonly making: boolean
  /** Two minutes passed and no bot came. */
  readonly overdue: boolean
  /** The id of the bot that came while the page waited. */
  readonly made: string | undefined
  readonly read: () => Promise<UserTelegramBots | undefined>
  /** Starts the wait for a bot beside the ones of these ids, when the link that makes one is pressed. */
  readonly expect: (ids: readonly string[]) => void
}

/** The user's own Telegram bots (task 21.10), and the wait for a new one made in Telegram. */
export function useUserTelegramBots(): TelegramBotsOfPage {
  const [api] = useState(() => createApiClient())
  const [state, setState] = useState<UserTelegramBots>()
  const [known, setKnown] = useState<readonly string[]>()
  const [made, setMade] = useState<string>()
  const [overdue, setOverdue] = useState(false)

  const read = useCallback(async (): Promise<UserTelegramBots | undefined> => {
    const { data } = await api.GET('/account/telegram-bots').catch(() => ({ data: undefined }))
    if (data) setState(data)
    return data
  }, [api])

  useEffect(() => {
    void api
      .GET('/account/telegram-bots')
      .then(({ data }) => {
        if (data) setState(data)
      })
      .catch(() => undefined)
  }, [api])

  useEffect(() => {
    if (known === undefined) return
    const poll = setInterval(() => {
      void read().then((answer) => {
        const came = answer?.bots.find((bot) => !known.includes(bot.id))
        if (came === undefined) return
        setMade(came.id)
        setKnown(undefined)
        setOverdue(false)
      })
    }, ASK_MS)
    const late = setTimeout(() => {
      setOverdue(true)
    }, NOTHING_HAPPENED_MS)
    return () => {
      clearInterval(poll)
      clearTimeout(late)
    }
  }, [known, read])

  const expect = (ids: readonly string[]): void => {
    setOverdue(false)
    setMade(undefined)
    setKnown(ids)
  }

  return { state, making: known !== undefined, overdue, made, read, expect }
}
