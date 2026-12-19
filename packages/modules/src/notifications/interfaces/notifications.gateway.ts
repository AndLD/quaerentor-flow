import { Inject, Injectable } from '@nestjs/common'
import { type OnGatewayConnection, type OnGatewayInit, WebSocketGateway, WebSocketServer } from '@nestjs/websockets'
import {
  type Notification,
  NOTIFICATION_EVENT,
  notificationHandshakeSchema,
  NOTIFICATIONS_SOCKET_PATH
} from '@quaerentor/contracts'
import type { Server, Socket } from 'socket.io'
import { type Sessions, SESSIONS, sessionSecretOf, type User, USER_ACCESS } from '../../accounts/index.js'
import { notificationAnswerOf } from '../application/notification-answer.js'
import { NOTIFICATIONS, type Notifications } from '../application/notifications.js'

interface Connected {
  userId: string
  /** The secret of the connection's session, which each push checks again. */
  secret: string | undefined
}

/** The events the server sends, each with one payload. */
type Sent = Record<string, (payload: unknown) => void>

type Connection = Socket<Record<string, never>, Sent, Record<string, never>, Connected>

const roomOf = (userId: string): string => `user:${userId}`

/** Whether the pages of this account may be told: the same accounts that may read the list. */
const isAdmitted = (user: User | null): user is User => user?.access === USER_ACCESS.Active && user.eraseAt === null

/**
 * Whether the page that connects is one of the site's own: a browser names the page's origin, and another site's must not read a user's
 * notifications with their cookie. A client that names none is no browser.
 */
export function isOwnOrigin(headers: Readonly<Record<string, string | string[] | undefined>>): boolean {
  const { origin } = headers
  if (typeof origin !== 'string') return true
  const host = headers['x-forwarded-host'] ?? headers['host']
  return URL.canParse(origin) && new URL(origin).host === host
}

/**
 * The live connection of the notifications (task 15.2, record 0007): admitted by the session's cookie, joined to the room of its user, told
 * of what it missed, and then of each new notification of that user while its session lasts.
 */
@Injectable()
@WebSocketGateway({ path: NOTIFICATIONS_SOCKET_PATH, serveClient: false })
export class NotificationsGateway implements OnGatewayInit, OnGatewayConnection {
  @WebSocketServer()
  private server!: Server

  constructor(
    @Inject(SESSIONS) private readonly sessions: Sessions,
    @Inject(NOTIFICATIONS) private readonly notifications: Notifications
  ) {}

  // Admitted before the connection opens, so that a refused one is never in a room
  afterInit(server: Server): void {
    server.use((socket, next) => {
      void this.admit(socket as Connection).then((admitted) => {
        next(admitted ? undefined : new Error('unauthorized'))
      })
    })
  }

  async handleConnection(socket: Connection): Promise<void> {
    const { userId } = socket.data
    await socket.join(roomOf(userId))
    const handshake = notificationHandshakeSchema.safeParse(socket.handshake.auth)
    const since = handshake.success ? handshake.data.since : undefined
    if (since === undefined) return
    // The newest page only: a page that missed more reads the list again
    const { items } = await this.notifications.page(userId)
    const missed = items.filter(({ at }) => at > new Date(since))
    socket.emit(NOTIFICATION_EVENT.Missed, missed.map(notificationAnswerOf))
  }

  /** Sends a new notification to the open pages of its user, and closes those whose session has ended since. */
  async push(userId: string, notification: Notification): Promise<void> {
    const sockets = await this.server.in(roomOf(userId)).fetchSockets()
    await Promise.all(
      sockets.map(async (socket) => {
        const { secret } = socket.data as Connected
        if (isAdmitted(await this.userOf(secret))) socket.emit(NOTIFICATION_EVENT.New, notification)
        else socket.disconnect(true)
      })
    )
  }

  private async admit(socket: Connection): Promise<boolean> {
    const { headers } = socket.handshake
    if (!isOwnOrigin(headers)) return false
    const secret = sessionSecretOf({ headers })
    const user = await this.userOf(secret)
    if (!isAdmitted(user)) return false
    Object.assign(socket.data, { userId: user.id, secret })
    return true
  }

  // A session that cannot be checked is not admitted: the page tries again
  private userOf(secret: string | undefined): Promise<User | null> {
    return this.sessions.userOf(secret).catch(() => null)
  }
}
