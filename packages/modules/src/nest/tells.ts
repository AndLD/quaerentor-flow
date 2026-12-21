import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common'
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
  /** True for a route that may succeed and change nothing: it tells only when its handler noted a change (`@ChangeNote`). */
  readonly onChange: boolean
}

/** The notification of a route's action, sent once it has succeeded (task 15.1); the notifications module reads it. */
export const Tells = (kind: NotificationKind, to: TellTo = TELL_TO.Self, onChange = false): MethodDecorator =>
  SetMetadata(TELLING, { kind, to, onChange } satisfies Telling)

/** The request of a route whose handler may note that it changed something. */
export interface NotedRequest {
  changed?: boolean
}

/** What a handler calls when its action changed something. */
export const ChangeNote = createParamDecorator((_data: unknown, context: ExecutionContext) => {
  const request = context.switchToHttp().getRequest<NotedRequest>()
  return (): void => {
    request.changed = true
  }
})
export type ChangeNoter = () => void

/** What a handler tells; none when it names none. */
export const tellingOf = (handler: object): Telling | undefined =>
  Reflect.getMetadata(TELLING, handler) as Telling | undefined
