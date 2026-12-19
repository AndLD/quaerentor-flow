import { Body, Controller, Delete, Get, Inject, NotFoundException, Param, Put } from '@nestjs/common'
import {
  PERMISSION,
  signUpSwitchesSchema,
  type SignUpSettings,
  type SignUpSwitches,
  type WaitingList,
  AUDIT_ACTION,
  AUDIT_TARGET
} from '@quaerentor/contracts'
import { z } from 'zod'
import { Requires, Audited, type AuditedCall, type AuditedTarget } from '../../access/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { SIGN_UP_ADMIN, type SignUpAdmin, type SignUpRefusal } from '../application/sign-up-admin.js'

const uuid = z.uuid()

/** An id of the path, or 404 for one that cannot be a person who waits. */
function idOf(value: string): string {
  if (!uuid.safeParse(value).success) throw new NotFoundException('No one of that id waits')
  return value
}

/** The list a change answers, or 404 for a person who does not wait. */
function listOf(result: WaitingList | SignUpRefusal): WaitingList {
  if (typeof result === 'string') throw new NotFoundException('No one of that id waits')
  return result
}

const waitingAudited = ({ params }: AuditedCall): AuditedTarget => ({
  type: AUDIT_TARGET.User,
  id: params['userId'] ?? null
})

/** The sign-up in the admin area (task 13.9): each route names the permission it needs. */
@Controller('admin/signup')
export class AdminSignUpController {
  constructor(@Inject(SIGN_UP_ADMIN) private readonly signUp: SignUpAdmin) {}

  @Get()
  @Requires(PERMISSION.SignupManage, PERMISSION.WaitlistApprove)
  settings(): Answer<SignUpSettings> {
    return this.signUp.settings()
  }

  @Put()
  @Requires(PERMISSION.SignupManage)
  @Audited(AUDIT_ACTION.SignupSwitches, ({ body }) => ({
    type: AUDIT_TARGET.SignUp,
    id: null,
    change: body as SignUpSwitches
  }))
  set(@Body(new ZodValidationPipe(signUpSwitchesSchema)) body: SignUpSwitches): Answer<SignUpSettings> {
    return this.signUp.set(body)
  }

  @Get('waiting')
  @Requires(PERMISSION.SignupManage, PERMISSION.WaitlistApprove)
  waiting(): Answer<WaitingList> {
    return this.signUp.waiting()
  }

  @Put('waiting/:userId/approval')
  @Requires(PERMISSION.WaitlistApprove)
  @Audited(AUDIT_ACTION.WaitlistApprove, waitingAudited)
  approve(@Param('userId') userId: string): Answer<WaitingList> {
    return this.signUp.approve(idOf(userId)).then(listOf)
  }

  @Delete('waiting/:userId')
  @Requires(PERMISSION.SignupManage)
  @Audited(AUDIT_ACTION.WaitlistRemove, waitingAudited)
  remove(@Param('userId') userId: string): Answer<WaitingList> {
    return this.signUp.remove(idOf(userId)).then(listOf)
  }
}
