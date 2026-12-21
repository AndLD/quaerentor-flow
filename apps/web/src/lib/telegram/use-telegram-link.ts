'use client'

import { TELEGRAM_LINK_STATE, type TelegramChat } from '@quaerentor/contracts'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createApiClient } from '@/lib/api/client'

/** How often the link asks whether Start was pressed. */
const ASK_MS = 3000

export interface TelegramJoin {
  /** The chat as last read; nothing before the first answer. */
  readonly state: TelegramChat | undefined
  /** The link to press Start by, while the page waits for the press. */
  readonly url: string | undefined
  readonly waiting: boolean
  readonly pending: boolean
  readonly failed: boolean
  /** The link's time ran out, or Start was not pressed by it. */
  readonly ended: boolean
  /** The chat joined is another user's, which only a move takes over. */
  readonly taken: boolean
  readonly join: (move: boolean) => Promise<void>
  readonly leave: () => Promise<void>
}

/**
 * The user's private chat with the service's Telegram bot (record 0013): joined by a press of Start from a link, which is waited for.
 * `onJoined` hears of a chat joined by a link of this page.
 */
export function useTelegramLink(onJoined?: () => void): TelegramJoin {
  const [api] = useState(() => createApiClient())
  const [state, setState] = useState<TelegramChat>()
  const [url, setUrl] = useState<string>()
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  /** The chat as it was when the link was made, to tell a link that ended from one that joined */
  const [before, setBefore] = useState<string>()
  const [ended, setEnded] = useState(false)
  const joined = useRef(onJoined)
  useEffect(() => {
    joined.current = onJoined
  }, [onJoined])

  const read = useCallback(async (): Promise<TelegramChat | undefined> => {
    const { data } = await api.GET('/account/telegram').catch(() => ({ data: undefined }))
    if (data) setState(data)
    return data
  }, [api])

  useEffect(() => {
    void api
      .GET('/account/telegram')
      .then(({ data }) => {
        if (data) setState(data)
      })
      .catch(() => undefined)
  }, [api])

  const waiting = url !== undefined && (state?.link === undefined || state.link.state === TELEGRAM_LINK_STATE.Waiting)

  useEffect(() => {
    if (!waiting) return
    const timer = setInterval(() => {
      void read().then((read_) => {
        // The link is gone: Start was pressed, or its time ran out
        if (read_ === undefined || read_.link !== undefined) return
        setUrl(undefined)
        const same = read_.chat?.joinedAt === before
        setEnded(same)
        if (!same && read_.chat !== undefined) joined.current?.()
      })
    }, ASK_MS)
    return () => {
      clearInterval(timer)
    }
  }, [waiting, read, before])

  const join = async (move: boolean): Promise<void> => {
    setPending(true)
    setFailed(false)
    setEnded(false)
    const { data } = await api.POST('/account/telegram/link', { body: { move } }).catch(() => ({ data: undefined }))
    if (data) {
      setBefore((await read())?.chat?.joinedAt)
      setUrl(data.url)
    } else setFailed(true)
    setPending(false)
  }

  const leave = async (): Promise<void> => {
    setPending(true)
    setFailed(false)
    const { error } = await api.DELETE('/account/telegram').catch(() => ({ error: true }))
    if (error) setFailed(true)
    setUrl(undefined)
    await read()
    setPending(false)
  }

  const taken = state?.link?.state === TELEGRAM_LINK_STATE.Taken
  return { state, url, waiting, pending, failed, ended, taken, join, leave }
}
