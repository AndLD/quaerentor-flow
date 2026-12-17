import { Controller, Get, Inject, Req, UseGuards } from '@nestjs/common'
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
import { ACCESS_CONTROL, type AccessControl } from '../application/access-control.js'

/** What the route reads of a request: the cookies of its session. */
type OwnRequest = Pick<CookieRequest, 'headers'>

/** The signed-in user's roles and permissions (the route `getOwnAccess`), which the web reads to show the admin area or not. */
@Controller('account/access')
@UseGuards(SignedIn)
export class OwnAccessController {
  constructor(
    @Inject(ACCESS_CONTROL) private readonly access: AccessControl,
    @Inject(SESSIONS) private readonly sessions: Sessions
  ) {}

  @Get()
  async get(@CurrentUser() user: User, @Req() request: OwnRequest): Promise<OwnAccess> {
    const [{ roles, permissions }, secondFactor] = await Promise.all([
      this.access.accessOf(user.id),
      this.sessions.hasSecondFactor(sessionSecretOf(request))
    ])
    return { roles: roles.map(({ id, name }) => ({ id, name })), permissions: [...permissions], secondFactor }
  }
}
