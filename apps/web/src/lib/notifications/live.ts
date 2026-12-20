import { type Notification, NOTIFICATION_EVENT, NOTIFICATIONS_SOCKET_PATH } from '@quaerentor/contracts'
import { io } from 'socket.io-client'

interface LiveHandlers {
  /** The connection is made, the first time or again: what came meanwhile is to be read. */
  readonly onConnect: () => void
  readonly onNew: (notification: Notification) => void
}

/** Opens the live connection of the notifications on the site's own origin, with the session's cookie; returns how to close it. */
export function openLive({ onConnect, onNew }: LiveHandlers): () => void {
  const socket = io({ path: NOTIFICATIONS_SOCKET_PATH })
  socket.on('connect', onConnect)
  socket.on(NOTIFICATION_EVENT.New, onNew)
  return () => {
    socket.close()
  }
}
