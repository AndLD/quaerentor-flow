'use client'

import type { Notification, NotificationCursor } from '@quaerentor/contracts'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createApiClient } from '@/lib/api/client'
import { openLive } from './live'

/** The most toasts on the screen at once: an older one gives way. */
export const MAX_TOASTS = 3

export interface NotificationCentre {
  /** Null until the list is read. */
  readonly items: readonly Notification[] | null
  readonly unread: number
  /** The last read or change failed. */
  readonly failed: boolean
  /** The new ones that show as toasts. */
  readonly toasts: readonly Notification[]
  readonly reload: () => void
  /** Reads the next older ones; null when there are none. */
  readonly loadOlder: (() => void) | null
  readonly readAll: () => void
  readonly dismiss: (id: string) => void
}

/** The signed-in person's notifications: read from the API, and kept up to date by the live connection while the page is open. */
export function useNotifications(): NotificationCentre {
  const [items, setItems] = useState<readonly Notification[]>([])
  const [loaded, setLoaded] = useState(false)
  const [unread, setUnread] = useState(0)
  const [next, setNext] = useState<NotificationCursor | null>(null)
  const [failed, setFailed] = useState(false)
  const [toasts, setToasts] = useState<readonly Notification[]>([])
  // Only the answer of the last question counts: an earlier one may be older than a notification that has come since
  const asked = useRef(0)

  // Promises, not `await`: the state is set in the callbacks of the answer, never while an effect runs
  const read = useCallback((after?: NotificationCursor): Promise<void> => {
    const question = ++asked.current
    return createApiClient()
      .POST('/notifications/search', { body: after === undefined ? {} : { after } })
      .then(
        ({ data }) => {
          if (question !== asked.current) return
          setFailed(data === undefined)
          if (data === undefined) return
          setItems((current) => (after === undefined ? data.items : [...current, ...data.items]))
          setLoaded(true)
          setUnread(data.unread)
          setNext(data.next)
        },
        () => {
          if (question === asked.current) setFailed(true)
        }
      )
  }, [])

  const reload = useCallback(() => {
    void read()
  }, [read])

  useEffect(() => {
    reload()
    return openLive({
      onConnect: reload,
      onNew: (notification) => {
        setToasts((current) => [...current, notification].slice(-MAX_TOASTS))
        reload()
      }
    })
  }, [reload])

  const dismiss = useCallback((id: string) => {
    setToasts((current) => current.filter((toast) => toast.id !== id))
  }, [])

  const readAll = async (): Promise<void> => {
    try {
      const { data } = await createApiClient().POST('/notifications/read-all')
      setFailed(data === undefined)
      // The list is read again: a question asked before the marking would answer with the old state
      if (data !== undefined) await read()
    } catch {
      setFailed(true)
    }
  }

  return {
    items: loaded ? items : null,
    unread,
    failed,
    toasts,
    reload,
    loadOlder:
      next === null
        ? null
        : () => {
            void read(next)
          },
    readAll: () => {
      void readAll()
    },
    dismiss
  }
}
