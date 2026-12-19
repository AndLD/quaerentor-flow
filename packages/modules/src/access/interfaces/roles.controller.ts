import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Put } from '@nestjs/common'
import {
  AUDIT_ACTION,
  AUDIT_TARGET,
  PERMISSION,
  type PermissionCatalog,
  type Role,
  type RoleInput,
  roleInputSchema,
  type RoleList
} from '@quaerentor/contracts'
import { CurrentUser, type User } from '../../accounts/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { ACCESS_CONTROL, type AccessControl } from '../application/access-control.js'
import { accessRefusal, idOf } from './access-error.js'
import { roleAnswer } from './answers.js'
import { Audited, type AuditedCall, type AuditedTarget, AuditNote, type AuditNoter } from './audited.js'
import { Requires } from './permitted.guard.js'

/** What the log keeps of a role made or changed: its name and permissions. */
const roleAudited = ({ answer }: AuditedCall): AuditedTarget => {
  const { id, name, permissions } = answer as Role
  return { type: AUDIT_TARGET.Role, id, change: { name, permissions } }
}

/** The catalog of permissions and the roles made of it (the routes `listPermissions` to `deleteRole`). */
@Controller('admin')
export class RolesController {
  constructor(@Inject(ACCESS_CONTROL) private readonly access: AccessControl) {}

  @Get('permissions')
  @Requires(PERMISSION.RolesManage)
  catalog(): PermissionCatalog {
    return { permissions: [...this.access.catalog()] }
  }

  @Get('roles')
  @Requires(PERMISSION.RolesManage, PERMISSION.AdminsManage)
  list(): Answer<RoleList> {
    return this.access.list().then((roles) => ({ roles: roles.map(roleAnswer) }))
  }

  @Post('roles')
  @HttpCode(200)
  @Requires(PERMISSION.RolesManage)
  @Audited(AUDIT_ACTION.RoleCreate, roleAudited)
  create(@CurrentUser() user: User, @Body(new ZodValidationPipe(roleInputSchema)) body: RoleInput): Answer<Role> {
    return this.access.createRole(user.id, body).then((made) => {
      if (!made.ok) throw accessRefusal(made.error)
      return roleAnswer(made.value)
    })
  }

  @Put('roles/:roleId')
  @Requires(PERMISSION.RolesManage)
  @Audited(AUDIT_ACTION.RoleUpdate, roleAudited)
  update(
    @CurrentUser() user: User,
    @Param('roleId') roleId: string,
    @Body(new ZodValidationPipe(roleInputSchema)) body: RoleInput
  ): Answer<Role> {
    return this.access.updateRole(user.id, idOf(roleId), body).then((changed) => {
      if (!changed.ok) throw accessRefusal(changed.error)
      return roleAnswer(changed.value)
    })
  }

  @Delete('roles/:roleId')
  @Requires(PERMISSION.RolesManage)
  @Audited(AUDIT_ACTION.RoleDelete, ({ params, note }) => ({
    type: AUDIT_TARGET.Role,
    id: params['roleId'] ?? null,
    change: note
  }))
  async delete(
    @CurrentUser() user: User,
    @Param('roleId') roleId: string,
    @AuditNote() note: AuditNoter
  ): Promise<{ deleted: true }> {
    const id = idOf(roleId)
    // Once it is gone, nothing says what it was called
    note({ name: (await this.access.list()).find((role) => role.id === id)?.name })
    const deleted = await this.access.deleteRole(user.id, id)
    if (!deleted.ok) throw accessRefusal(deleted.error)
    return { deleted: true as const }
  }
}
