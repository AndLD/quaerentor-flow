import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Put
} from '@nestjs/common'
import {
  AUDIT_ACTION,
  AUDIT_TARGET,
  PERMISSION,
  type ServiceAction,
  type ServiceResources,
  type TestLimits,
  testLimitsSchema
} from '@quaerentor/contracts'
import { Audited, type AuditedCall, type AuditedTarget, Requires } from '../../access/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { SERVICE_RESOURCES, type ServiceResourcesOfAdmin } from '../application/service-resources.js'

const DONE: ServiceAction = { done: true }

const handled = (found: boolean): ServiceAction => {
  if (!found) throw new NotFoundException('No such key')
  return DONE
}

const keyAudited = ({ params }: AuditedCall): AuditedTarget => ({
  type: AUDIT_TARGET.ServiceKey,
  id: params['keyId'] ?? ''
})

const limitsAudited = ({ body }: AuditedCall): AuditedTarget => ({
  type: AUDIT_TARGET.TestMode,
  id: 'limits',
  change: { ...(body as TestLimits) }
})

/** The service's own resources in the admin area (task 21.7): each route names the permission it needs, and none answers a key. */
@Controller('admin/service')
export class ServiceResourcesController {
  constructor(@Inject(SERVICE_RESOURCES) private readonly resources: ServiceResourcesOfAdmin) {}

  @Get()
  @Requires(PERMISSION.DashboardView)
  read(): Answer<ServiceResources> {
    return this.resources.read()
  }

  @Post('keys/:keyId/withdraw')
  @HttpCode(200)
  @Requires(PERMISSION.DefaultsManage)
  @Audited(AUDIT_ACTION.ServiceKeyWithdraw, keyAudited)
  withdraw(@Param('keyId', ParseUUIDPipe) keyId: string): Answer<ServiceAction> {
    return this.resources.withdraw(keyId).then(handled)
  }

  @Post('keys/:keyId/restore')
  @HttpCode(200)
  @Requires(PERMISSION.DefaultsManage)
  @Audited(AUDIT_ACTION.ServiceKeyRestore, keyAudited)
  restore(@Param('keyId', ParseUUIDPipe) keyId: string): Answer<ServiceAction> {
    return this.resources.restore(keyId).then(handled)
  }

  @Put('test-limits')
  @Requires(PERMISSION.DefaultsManage)
  @Audited(AUDIT_ACTION.TestModeLimits, limitsAudited)
  changeLimits(@Body(new ZodValidationPipe(testLimitsSchema)) limits: TestLimits): Answer<ServiceAction> {
    return this.resources.changeLimits(limits).then(() => DONE)
  }
}
