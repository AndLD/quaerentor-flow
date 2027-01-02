import { Controller, Delete, Get, Header, Inject, NotFoundException, Param, ParseUUIDPipe } from '@nestjs/common'
import {
  AUDIT_ACTION,
  AUDIT_TARGET,
  PERMISSION,
  type SalesRequests as SalesRequestsAnswer
} from '@quaerentor/contracts'
import { Audited, Requires } from '../../access/index.js'
import { type Answer } from '../../nest/index.js'
import { SALES_REQUESTS, type SalesRequests } from '../application/sales-requests.js'

/**
 * The requests of "Contact sales" (task 17.10): `plans.manage` reads and deletes them, and each deletion is a line of the audit log. The entry names
 * the request's id and none of the words that a visitor wrote. The plan an admin gives a customer is in `PlanGrantsController` (17.6).
 */
@Controller('admin')
@Requires(PERMISSION.PlansManage)
export class SalesAdminController {
  constructor(@Inject(SALES_REQUESTS) private readonly requests: SalesRequests) {}

  @Get('sales-requests')
  @Header('Cache-Control', 'no-store')
  list(): Answer<SalesRequestsAnswer> {
    return this.requests.waiting().then((requests) => ({ requests: [...requests] }))
  }

  @Delete('sales-requests/:requestId')
  @Header('Cache-Control', 'no-store')
  @Audited(AUDIT_ACTION.SalesRequestDelete, ({ params }) => ({
    type: AUDIT_TARGET.SalesRequest,
    id: params['requestId'] ?? null,
    change: {}
  }))
  delete(@Param('requestId', new ParseUUIDPipe()) requestId: string): Answer<SalesRequestsAnswer> {
    return this.requests.delete(requestId).then((result) => {
      if (!result.ok) throw new NotFoundException('No such request')
      return { requests: [...result.value] }
    })
  }
}
