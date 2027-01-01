import {
  ConflictException,
  Controller,
  Header,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  ServiceUnavailableException
} from '@nestjs/common'
import { AUDIT_ACTION, AUDIT_TARGET, type ComparisonReport, PERMISSION } from '@quaerentor/contracts'
import { Audited, Requires } from '../../access/index.js'
import { SUBSCRIPTION_COMPARISON, type SubscriptionComparison } from '../application/subscription-comparison.js'

/**
 * The comparison with the gateway for one user, which an admin starts (task 17.12): `buying.manage`, and a line of the audit log. It reads what the
 * daily pass reads, for the user's subscriptions only, and brings them to the gateway's state by the handlers of a webhook.
 */
@Controller('admin/users/:userId')
@Requires(PERMISSION.BuyingManage)
export class AdminComparisonController {
  constructor(@Inject(SUBSCRIPTION_COMPARISON) private readonly comparison: SubscriptionComparison) {}

  @Post('subscription-comparison')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @Audited(AUDIT_ACTION.BillingCompare, ({ params }) => ({
    type: AUDIT_TARGET.User,
    id: params['userId'] ?? null,
    change: {}
  }))
  async compare(@Param('userId', new ParseUUIDPipe()) userId: string): Promise<ComparisonReport> {
    if (!this.comparison.available) throw new ServiceUnavailableException('No payment gateway is set')
    const report = await this.comparison.compareUser(userId)
    if (report === null) throw new ConflictException('A comparison is running')
    return report
  }
}
