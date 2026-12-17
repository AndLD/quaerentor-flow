import { Controller, Get, Inject, UseGuards } from '@nestjs/common'
import type { OwnAccess } from '@quaerentor/contracts'
import { CurrentUser, SignedIn, type User } from '../../accounts/index.js'
import type { Answer } from '../../nest/index.js'
import { ACCESS_CONTROL, type AccessControl } from '../application/access-control.js'

/** The signed-in user's roles and permissions (the route `getOwnAccess`), which the web reads to show the admin area or not. */
@Controller('account/access')
@UseGuards(SignedIn)
export class OwnAccessController {
  constructor(@Inject(ACCESS_CONTROL) private readonly access: AccessControl) {}

  @Get()
  get(@CurrentUser() user: User): Answer<OwnAccess> {
    return this.access.accessOf(user.id).then(({ roles, permissions }) => ({
      roles: roles.map(({ id, name }) => ({ id, name })),
      permissions: [...permissions]
    }))
  }
}
