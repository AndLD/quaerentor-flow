import { Controller, createParamDecorator, type ExecutionContext, Get, Inject, UseGuards } from '@nestjs/common'
import type { OwnAccess } from '@quaerentor/contracts'
import {
  type CookieRequest,
  CurrentUser,
  SESSIONS,
  SignedIn,
  sessionSecretOf,
  type Sessions,
  type User
} from '../../accounts/index.js'
import type { Answer } from '../../nest/index.js'
import { ACCESS_CONTROL, type AccessControl } from '../application/access-control.js'

/** The secret of the session of a request, which the route reads to ask whether the session passed the second factor. */
export const sessionSecretFrom = (_data: unknown, context: ExecutionContext): string | undefined =>
  sessionSecretOf(context.switchToHttp().getRequest<CookieRequest>())

export const SessionSecret = createParamDecorator(sessionSecretFrom)

/** The signed-in user's roles and permissions (the route `getOwnAccess`), which the web reads to show the admin area or not. */
@Controller('account/access')
@UseGuards(SignedIn)
export class OwnAccessController {
  constructor(
    @Inject(ACCESS_CONTROL) private readonly access: AccessControl,
    @Inject(SESSIONS) private readonly sessions: Sessions
  ) {}

  @Get()
  get(@CurrentUser() user: User, @SessionSecret() secret: string | undefined): Answer<OwnAccess> {
    return Promise.all([this.access.accessOf(user.id), this.sessions.hasSecondFactor(secret)]).then(
      ([{ roles, permissions }, secondFactor]) => ({
        roles: roles.map(({ id, name }) => ({ id, name })),
        permissions: [...permissions],
        secondFactor
      })
    )
  }
}
