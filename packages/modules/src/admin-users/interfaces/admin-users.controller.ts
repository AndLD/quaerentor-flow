import {
  Body,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  Post,
  Put,
  Delete
} from '@nestjs/common'
import {
  API_ERROR_CODE,
  type AdminUserDetail,
  type AdminUserLimits,
  type AdminUserList,
  limitOverrideSchema,
  type LimitOverride,
  PERMISSION,
  userSearchSchema,
  type UserSearch
} from '@quaerentor/contracts'
import { Requires } from '../../access/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { USER_ADMIN, USER_ADMIN_REFUSAL, type UserAdmin, type UserAdminRefusal } from '../application/user-admin.js'
import { z } from 'zod'

const uuid = z.uuid()

/** An id of the path, or 404 for one that cannot be an id. */
function idOf(value: string): string {
  if (!uuid.safeParse(value).success) throw new NotFoundException('No such user')
  return value
}

/** The HTTP error of a change that was refused. */
function refusal(refused: UserAdminRefusal): Error {
  switch (refused) {
    case USER_ADMIN_REFUSAL.NotFound:
      return new NotFoundException('No such user')
    case USER_ADMIN_REFUSAL.IsAdmin:
      return new ConflictException({
        code: API_ERROR_CODE.UserIsAdmin,
        message: 'A user who holds a role is blocked only after their roles are taken'
      })
    case USER_ADMIN_REFUSAL.NotActive:
      return new ConflictException({
        code: API_ERROR_CODE.UserNotActive,
        message: 'Only an active user is blocked'
      })
  }
}

/** The users of the admin area (task 13.3): each route names the permission it needs. */
@Controller('admin/users')
@Requires(PERMISSION.UsersView)
export class AdminUsersController {
  constructor(@Inject(USER_ADMIN) private readonly users: UserAdmin) {}

  /** By a body, so that a search by an email is in no address and no log of one. */
  @Post('search')
  @HttpCode(200)
  search(@Body(new ZodValidationPipe(userSearchSchema)) body: UserSearch): Answer<AdminUserList> {
    return this.users.search(body)
  }

  @Get(':userId')
  async read(@Param('userId') userId: string): Promise<AdminUserDetail> {
    const detail = await this.users.detail(idOf(userId))
    if (detail === null) throw refusal(USER_ADMIN_REFUSAL.NotFound)
    return detail
  }

  @Put(':userId/block')
  @Requires(PERMISSION.UsersManage)
  async block(@Param('userId') userId: string): Promise<AdminUserDetail> {
    const blocked = await this.users.block(idOf(userId))
    if (!blocked.ok) throw refusal(blocked.error)
    return blocked.value
  }

  @Delete(':userId/block')
  @Requires(PERMISSION.UsersManage)
  async unblock(@Param('userId') userId: string): Promise<AdminUserDetail> {
    const unblocked = await this.users.unblock(idOf(userId))
    if (!unblocked.ok) throw refusal(unblocked.error)
    return unblocked.value
  }

  @Put(':userId/limits')
  @Requires(PERMISSION.UsersLimits)
  async limits(
    @Param('userId') userId: string,
    @Body(new ZodValidationPipe(limitOverrideSchema)) body: LimitOverride
  ): Promise<AdminUserLimits> {
    const saved = await this.users.setLimits(idOf(userId), body)
    if (!saved.ok) throw refusal(saved.error)
    return saved.value
  }
}
