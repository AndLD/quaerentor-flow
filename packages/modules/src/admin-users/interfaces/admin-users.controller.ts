import { NOTIFICATION_KIND } from '@quaerentor/kernel'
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
  applyLimitPresetSchema,
  type ApplyLimitPreset,
  limitOverrideSchema,
  type LimitOverride,
  PERMISSION,
  userSearchSchema,
  userServiceKeysSchema,
  type UserServiceKeys,
  userTestModeSchema,
  type UserTestMode,
  type UserSearch,
  AUDIT_ACTION,
  AUDIT_TARGET
} from '@quaerentor/contracts'
import type { Result } from '@quaerentor/kernel'
import { Requires, Audited, type AuditedCall, type AuditedTarget } from '../../access/index.js'
import { ChangeNote, type ChangeNoter, TELL_TO, Tells, type Answer, ZodValidationPipe } from '../../nest/index.js'
import { LIMIT_PRESETS, type LimitPresets } from '../application/limit-presets.js'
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

/** What a change answers, or the HTTP error of its refusal. */
function detailOf<Value>(result: Result<Value, UserAdminRefusal>): Value {
  if (!result.ok) throw refusal(result.error)
  return result.value
}

const userAudited = ({ params }: AuditedCall): AuditedTarget => ({
  type: AUDIT_TARGET.User,
  id: params['userId'] ?? null
})

/** A change of a user that the log keeps: who was changed, and to what. */
const userChangeAudited = ({ params, body }: AuditedCall): AuditedTarget => ({
  type: AUDIT_TARGET.User,
  id: params['userId'] ?? null,
  change: body as LimitOverride | UserTestMode
})

/** The users of the admin area (task 13.3): each route names the permission it needs. */
@Controller('admin/users')
@Requires(PERMISSION.UsersView)
export class AdminUsersController {
  constructor(
    @Inject(USER_ADMIN) private readonly users: UserAdmin,
    @Inject(LIMIT_PRESETS) private readonly presets: LimitPresets
  ) {}

  /** By a body, so that a search by an email is in no address and no log of one. */
  @Post('search')
  @HttpCode(200)
  search(@Body(new ZodValidationPipe(userSearchSchema)) body: UserSearch): Answer<AdminUserList> {
    return this.users.search(body)
  }

  @Get(':userId')
  read(@Param('userId') userId: string): Answer<AdminUserDetail> {
    return this.users.detail(idOf(userId)).then((detail) => {
      if (detail === null) throw refusal(USER_ADMIN_REFUSAL.NotFound)
      return detail
    })
  }

  @Put(':userId/block')
  @Tells(NOTIFICATION_KIND.AccountBlocked, TELL_TO.Subject, true)
  @Requires(PERMISSION.UsersManage)
  @Audited(AUDIT_ACTION.UserBlock, userAudited)
  block(@Param('userId') userId: string, @ChangeNote() changed?: ChangeNoter): Answer<AdminUserDetail> {
    return this.users.block(idOf(userId), changed).then(detailOf)
  }

  @Delete(':userId/block')
  @Tells(NOTIFICATION_KIND.AccountUnblocked, TELL_TO.Subject, true)
  @Requires(PERMISSION.UsersManage)
  @Audited(AUDIT_ACTION.UserUnblock, userAudited)
  unblock(@Param('userId') userId: string, @ChangeNote() changed?: ChangeNoter): Answer<AdminUserDetail> {
    return this.users.unblock(idOf(userId), changed).then(detailOf)
  }

  /** Puts a user's bots on the service's keys, or back on their own (task 13.21); the log keeps whether the hint of the countries was shown. */
  @Put(':userId/service-keys')
  @Requires(PERMISSION.UsersLimits)
  @Audited(AUDIT_ACTION.UserServiceKeys, ({ params, body, answer }) => ({
    type: AUDIT_TARGET.User,
    id: params['userId'] ?? null,
    change: { on: (body as UserServiceKeys).on, regionHint: (answer as AdminUserDetail).serviceKeys.regionHint }
  }))
  serviceKeys(
    @Param('userId') userId: string,
    @Body(new ZodValidationPipe(userServiceKeysSchema)) body: UserServiceKeys,
    @ChangeNote() changed?: ChangeNoter
  ): Answer<AdminUserDetail> {
    return this.users.setServiceKeys(idOf(userId), body.on, changed).then(detailOf)
  }

  @Put(':userId/test-mode')
  @Requires(PERMISSION.UsersLimits)
  @Audited(AUDIT_ACTION.UserTestMode, userChangeAudited)
  testMode(
    @Param('userId') userId: string,
    @Body(new ZodValidationPipe(userTestModeSchema)) body: UserTestMode,
    @ChangeNote() changed?: ChangeNoter
  ): Answer<AdminUserDetail> {
    return this.users.setTestClosed(idOf(userId), body.closed, changed).then(detailOf)
  }

  /** Copies the limits that a preset names to the user's raised limits (task 13.19); the user is told as of any change of limits. */
  @Post(':userId/limits/apply-preset')
  @HttpCode(200)
  @Tells(NOTIFICATION_KIND.LimitsChanged, TELL_TO.Subject)
  @Requires(PERMISSION.UsersLimits)
  @Audited(AUDIT_ACTION.UserApplyLimitPreset, ({ params, body, answer }) => ({
    type: AUDIT_TARGET.User,
    id: params['userId'] ?? null,
    change: { presetId: (body as ApplyLimitPreset).presetId, override: (answer as AdminUserLimits).override }
  }))
  applyPreset(
    @Param('userId') userId: string,
    @Body(new ZodValidationPipe(applyLimitPresetSchema)) body: ApplyLimitPreset
  ): Answer<AdminUserLimits> {
    const id = idOf(userId)
    return this.presets.find(body.presetId).then(async (preset) => {
      if (preset === null) throw new NotFoundException('No such preset')
      return detailOf(await this.users.applyPreset(id, preset.limits))
    })
  }

  @Put(':userId/limits')
  @Tells(NOTIFICATION_KIND.LimitsChanged, TELL_TO.Subject)
  @Requires(PERMISSION.UsersLimits)
  @Audited(AUDIT_ACTION.UserLimits, userChangeAudited)
  limits(
    @Param('userId') userId: string,
    @Body(new ZodValidationPipe(limitOverrideSchema)) body: LimitOverride
  ): Answer<AdminUserLimits> {
    return this.users.setLimits(idOf(userId), body).then(detailOf)
  }
}
