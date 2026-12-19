import { SetMetadata } from '@nestjs/common'
import type { NotificationKind } from '@quaerentor/kernel'

const TELLING = Symbol('Telling')

/** Who a route's notification is for. */
export const TELL_TO = {
  /** The signed-in user who did it. */
  Self: 'self',
  /** The user the route names (`:userId`), whom an admin acted on. */
  Subject: 'subject',
  /** The admins whose roles let them act on it. */
  Admins: 'admins'
} as const

export type TellTo = (typeof TELL_TO)[keyof typeof TELL_TO]

export interface Telling {
  readonly kind: NotificationKind
  readonly to: TellTo
}

/** The notification of a route's action, sent once it has succeeded (task 15.1); the notifications module reads it. */
export const Tells = (kind: NotificationKind, to: TellTo = TELL_TO.Self): MethodDecorator =>
  SetMetadata(TELLING, { kind, to } satisfies Telling)

/** What a handler tells; none when it names none. */
export const tellingOf = (handler: object): Telling | undefined =>
  Reflect.getMetadata(TELLING, handler) as Telling | undefined
