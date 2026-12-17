import { Body, Controller, Delete, Get, HttpCode, Inject, NotFoundException, Param, Post, Put } from '@nestjs/common'
import {
  type Admin,
  type AdminList,
  type FindAdmin,
  findAdminSchema,
  PERMISSION
} from '@quaerentor/contracts'
import { CurrentUser, type User } from '../../accounts/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { ACCESS_CONTROL, type AccessControl } from '../application/access-control.js'
import { accessRefusal, idOf } from './access-error.js'
import { adminAnswer } from './answers.js'
import { Requires } from './permitted.guard.js'

/** Who holds which role (the routes `listAdmins` to `revokeRole`): every route needs `admins.manage`. */
@Controller('admin/admins')
@Requires(PERMISSION.AdminsManage)
export class AdminsController {
  constructor(@Inject(ACCESS_CONTROL) private readonly access: AccessControl) {}

  @Get()
  list(): Answer<AdminList> {
    return this.access.admins().then((admins) => ({ admins: admins.map(adminAnswer) }))
  }

  /** By a body, so that the email is in no address and no log of one. */
  @Post('search')
  @HttpCode(200)
  find(@Body(new ZodValidationPipe(findAdminSchema)) body: FindAdmin): Answer<Admin> {
    return this.access.findAdmin(body.email).then((admin) => {
      if (admin === null) throw new NotFoundException('No one user has the email')
      return adminAnswer(admin)
    })
  }

  @Put(':userId/roles/:roleId')
  grant(
    @CurrentUser() user: User,
    @Param('userId') userId: string,
    @Param('roleId') roleId: string
  ): Answer<Admin> {
    return this.access.grant(user.id, idOf(userId), idOf(roleId)).then((granted) => {
      if (!granted.ok) throw accessRefusal(granted.error)
      return adminAnswer(granted.value)
    })
  }

  @Delete(':userId/roles/:roleId')
  revoke(
    @CurrentUser() user: User,
    @Param('userId') userId: string,
    @Param('roleId') roleId: string
  ): Answer<Admin> {
    return this.access.revoke(user.id, idOf(userId), idOf(roleId)).then((revoked) => {
      if (!revoked.ok) throw accessRefusal(revoked.error)
      return adminAnswer(revoked.value)
    })
  }
}
