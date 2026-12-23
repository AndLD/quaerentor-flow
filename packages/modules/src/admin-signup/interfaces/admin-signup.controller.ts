import { Body, Controller, Delete, Get, Inject, NotFoundException, Param, Post, Put } from '@nestjs/common'
import {
  PERMISSION,
  admitNextSchema,
  signUpSwitchesSchema,
  type AdmissionPreview,
  type AdmissionResult,
  type AdmitNext,
  type SignUpSettings,
  type SignUpSwitches,
  type WaitingList,
  type WaitlistGroups,
  AUDIT_ACTION,
  AUDIT_TARGET
} from '@quaerentor/contracts'
import { z } from 'zod'
import {
  Requires,
  Audited,
  AuditNote,
  type AuditedCall,
  type AuditedTarget,
  type AuditNoter
} from '../../access/index.js'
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

/** The people a number let in: an entry of the audit log for each, as the approval of one makes, with the group they came in. */
const admittedAudited = ({ note }: AuditedCall): readonly NonNullable<AuditedTarget>[] =>
  ((note['admitted'] as readonly string[] | undefined) ?? []).map((id) => ({
    type: AUDIT_TARGET.User,
    id,
    change: { group: note['group'] }
  }))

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

  @Post('waiting/preview')
  @Requires(PERMISSION.WaitlistApprove)
  preview(@Body(new ZodValidationPipe(admitNextSchema)) { count }: AdmitNext): Answer<AdmissionPreview> {
    return this.signUp.preview(count)
  }

  @Post('waiting/admission')
  @Requires(PERMISSION.WaitlistApprove)
  @Audited(AUDIT_ACTION.WaitlistApprove, admittedAudited)
  async admit(
    @Body(new ZodValidationPipe(admitNextSchema)) { count }: AdmitNext,
    @AuditNote() note: AuditNoter
  ): Promise<AdmissionResult> {
    const { result, groupId, admittedIds } = await this.signUp.admit(count)
    note({ group: groupId, admitted: admittedIds })
    return result
  }

  @Get('groups')
  @Requires(PERMISSION.SignupManage, PERMISSION.WaitlistApprove)
  groups(): Answer<WaitlistGroups> {
    return this.signUp.groups()
  }

  @Delete('waiting/:userId')
  @Requires(PERMISSION.SignupManage)
  @Audited(AUDIT_ACTION.WaitlistRemove, waitingAudited)
  remove(@Param('userId') userId: string): Answer<WaitingList> {
    return this.signUp.remove(idOf(userId)).then(listOf)
  }
}
