import { Inject, Injectable } from '@nestjs/common'
import { type OnGatewayConnection, type OnGatewayInit, WebSocketGateway, WebSocketServer } from '@nestjs/websockets'
import {
  type Notification,
  NOTIFICATION_EVENT,
  notificationHandshakeSchema,
  NOTIFICATIONS_SOCKET_PATH
} from '@quaerentor/contracts'
import type { Logger } from '@quaerentor/kernel'
import type { Server, Socket } from 'socket.io'
import { LOGGER } from '../../nest/index.js'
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

/** The most open connections of one user, each a page or a device: a further one is refused. */
export const MAX_CONNECTIONS = 10

/** The most bytes of one message from a page, which sends a handshake and nothing more. */
const MAX_MESSAGE_BYTES = 4096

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
 * Whether a transport is opened at all: from the site's own page, with a session's cookie. Checked before anything is read of the store, so
 * that another site's page and a visitor cost nothing.
 */
export const allowRequest = (
  { headers }: { readonly headers: Readonly<Record<string, string | string[] | undefined>> },
  answer: (error: string | null, allowed: boolean) => void
): void => {
  answer(null, isOwnOrigin(headers) && sessionSecretOf({ headers }) !== undefined)
}

/**
 * The live connection of the notifications (task 15.2, record 0007): admitted by the session's cookie, joined to the room of its user, told
 * of what it missed, and then of each new notification of that user while its session lasts.
 */
@Injectable()
@WebSocketGateway({
  path: NOTIFICATIONS_SOCKET_PATH,
  serveClient: false,
  maxHttpBufferSize: MAX_MESSAGE_BYTES,
  allowRequest
})
export class NotificationsGateway implements OnGatewayInit, OnGatewayConnection {
  @WebSocketServer()
  private server!: Server

  constructor(
    @Inject(SESSIONS) private readonly sessions: Sessions,
    @Inject(NOTIFICATIONS) private readonly notifications: Notifications,
    @Inject(LOGGER) private readonly log: Logger
  ) {}

  // Admitted before the connection opens, so that a refused one is never in a room
  afterInit(server: Server): void {
    server.use((socket, next) => {
      this.admit(server, socket as Connection).then(
        (admitted) => {
          next(admitted ? undefined : new Error('unauthorized'))
        },
        (error: unknown) => {
          this.log.error({ error }, 'a live connection was not checked')
          next(new Error('unauthorized'))
        }
      )
    })
  }

  async handleConnection(socket: Connection): Promise<void> {
    const { userId } = socket.data
    await socket.join(roomOf(userId))
    const handshake = notificationHandshakeSchema.safeParse(socket.handshake.auth)
    const since = handshake.success ? handshake.data.since : undefined
    if (since === undefined) return
    // Nest does not wait for this handler: a failure here would end the process
    try {
      // The newest page only: a page that missed more reads the list again
      const { items } = await this.notifications.page(userId)
      const missed = items.filter(({ at }) => at > new Date(since))
      socket.emit(NOTIFICATION_EVENT.Missed, missed.map(notificationAnswerOf))
    } catch (error) {
      this.log.error({ error }, 'what a page missed was not read')
    }
  }

  /** Sends a new notification to the open pages of its user, and closes those whose session has ended since. */
  async push(userId: string, notification: Notification): Promise<void> {
    const sockets = await this.server.in(roomOf(userId)).fetchSockets()
    // The pages of one browser share a session, which is checked once
    const checked = new Map<string | undefined, Promise<boolean>>()
    const holds = (secret: string | undefined): Promise<boolean> => {
      const held = checked.get(secret) ?? this.userOf(secret).then(isAdmitted)
      checked.set(secret, held)
      return held
    }
    await Promise.all(
      sockets.map(async (socket) => {
        if (await holds((socket.data as Connected).secret)) socket.emit(NOTIFICATION_EVENT.New, notification)
        else socket.disconnect(true)
      })
    )
  }

  private async admit(server: Server, socket: Connection): Promise<boolean> {
    const secret = sessionSecretOf({ headers: socket.handshake.headers })
    const user = await this.userOf(secret)
    if (!isAdmitted(user)) return false
    if ((await server.in(roomOf(user.id)).fetchSockets()).length >= MAX_CONNECTIONS) return false
    Object.assign(socket.data, { userId: user.id, secret })
    return true
  }

  // A session that cannot be checked is not admitted: the page tries again
  private userOf(secret: string | undefined): Promise<User | null> {
    return this.sessions.userOf(secret).catch(() => null)
  }
}
