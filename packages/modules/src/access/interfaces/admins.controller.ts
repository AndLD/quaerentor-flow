import { NOTIFICATION_KIND } from '@quaerentor/kernel'
import { Body, Controller, Delete, Get, HttpCode, Inject, NotFoundException, Param, Post, Put } from '@nestjs/common'
import {
  type Admin,
  type AdminList,
  AUDIT_ACTION,
  AUDIT_TARGET,
  type FindAdmin,
  findAdminSchema,
  PERMISSION
} from '@quaerentor/contracts'
import { CurrentUser, type User } from '../../accounts/index.js'
import { ChangeNote, type ChangeNoter, TELL_TO, Tells, type Answer, ZodValidationPipe } from '../../nest/index.js'
import { ACCESS_CONTROL, type AccessControl } from '../application/access-control.js'
import { accessRefusal, idOf } from './access-error.js'
import { adminAnswer } from './answers.js'
import { Audited, AuditNote, type AuditNoter } from './audited.js'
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
  @Tells(NOTIFICATION_KIND.RolesChanged, TELL_TO.Admins, true)
  @Audited(AUDIT_ACTION.AdminGrantRole, ({ params, answer }) => ({
    type: AUDIT_TARGET.User,
    id: params['userId'] ?? null,
    change: {
      roleId: params['roleId'],
      role: (answer as Admin).roles.find((role) => role.id === params['roleId'])?.name
    }
  }))
  grant(
    @CurrentUser() user: User,
    @Param('userId') userId: string,
    @Param('roleId') roleId: string,
    @ChangeNote() changed?: ChangeNoter
  ): Answer<Admin> {
    return this.access.grant(user.id, idOf(userId), idOf(roleId), changed).then((granted) => {
      if (!granted.ok) throw accessRefusal(granted.error)
      return adminAnswer(granted.value)
    })
  }

  @Delete(':userId/roles/:roleId')
  @Tells(NOTIFICATION_KIND.RolesChanged, TELL_TO.Admins, true)
  @Audited(AUDIT_ACTION.AdminRevokeRole, ({ params, note }) => ({
    type: AUDIT_TARGET.User,
    id: params['userId'] ?? null,
    change: { roleId: params['roleId'], ...note }
  }))
  async revoke(
    @CurrentUser() user: User,
    @Param('userId') userId: string,
    @Param('roleId') roleId: string,
    @AuditNote() note: AuditNoter,
    @ChangeNote() changed?: ChangeNoter
  ): Promise<Admin> {
    const role = idOf(roleId)
    note({ role: (await this.access.list()).find((known) => known.id === role)?.name })
    const revoked = await this.access.revoke(user.id, idOf(userId), role, changed)
    if (!revoked.ok) throw accessRefusal(revoked.error)
    return adminAnswer(revoked.value)
  }
}
