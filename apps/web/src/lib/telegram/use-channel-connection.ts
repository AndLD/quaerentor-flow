'use client'

import { type ChannelConnection, CONNECTION_STATE } from '@quaerentor/contracts'
import { useCallback, useEffect, useState } from 'react'
import { createApiClient } from '@/lib/api/client'
import { type Failure, failureOf, NETWORK_FAILURE } from '@/lib/forms/failure'

const ASK_MS = 3000

export interface ConnectionOfPage {
  /** The connecting as last read; nothing when there is none. */
  readonly connection: ChannelConnection | undefined
  readonly pending: boolean
  readonly failure: Failure | null
  readonly start: (telegramBotId: string) => Promise<void>
  readonly confirm: () => Promise<void>
  readonly cancel: () => Promise<void>
}

/** The state in which the page still asks what became of the connecting. */
const WAITING: readonly string[] = [CONNECTION_STATE.Waiting, CONNECTION_STATE.Shared, CONNECTION_STATE.Confirmed]

/**
 * The connecting of a channel to a bot (task 21.10), asked about while it goes on, so that the page goes on by itself. A wait that goes on
 * when the page is opened is shown; one that ended earlier is not. `onConnected` hears of a channel connected while the page looked.
 */
export function useChannelConnection(botId: string, onConnected: () => void): ConnectionOfPage {
  const [api] = useState(() => createApiClient())
  const [connection, setConnection] = useState<ChannelConnection>()
  const [pending, setPending] = useState(false)
  const [failure, setFailure] = useState<Failure | null>(null)
  const path = { params: { path: { botId } } }

  useEffect(() => {
    void api
      .GET('/bots/{botId}/channel-connection', { params: { path: { botId } } })
      .then(({ data }) => {
        const found = data?.connection
        if (found !== undefined && WAITING.includes(found.state)) setConnection(found)
      })
      .catch(() => undefined)
  }, [api, botId])

  const asking = connection !== undefined && WAITING.includes(connection.state)

  useEffect(() => {
    if (!asking) return
    const timer = setInterval(() => {
      void api
        .GET('/bots/{botId}/channel-connection', { params: { path: { botId } } })
        .then(({ data }) => {
          if (data === undefined) return
          setConnection(data.connection)
          if (data.connection?.state === CONNECTION_STATE.Connected) onConnected()
        })
        .catch(() => undefined)
    }, ASK_MS)
    return () => {
      clearInterval(timer)
    }
  }, [api, botId, asking, onConnected])

  const sent = useCallback(
    async (call: () => Promise<{ data?: { connection?: ChannelConnection }; error?: unknown }>): Promise<void> => {
      setPending(true)
      setFailure(null)
      try {
        const { data, error } = await call()
        if (data) setConnection(data.connection)
        else setFailure(failureOf(error))
      } catch {
        setFailure(NETWORK_FAILURE)
      }
      setPending(false)
    },
    []
  )

  return {
    connection,
    pending,
    failure,
    start: (telegramBotId) =>
      sent(() => api.POST('/bots/{botId}/channel-connection', { ...path, body: { telegramBotId } })),
    confirm: () => sent(() => api.POST('/bots/{botId}/channel-connection/confirm', path)),
    cancel: async () => {
      await api.DELETE('/bots/{botId}/channel-connection', path).catch(() => undefined)
      setConnection(undefined)
    }
  }
}
