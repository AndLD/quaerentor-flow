import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post
} from '@nestjs/common'
import {
  type BillingList,
  type BillingSearch,
  billingSearchSchema,
  type BillingTotals,
  type PaymentList,
  type PaymentSearch,
  paymentSearchSchema,
  PERMISSION,
  type UserBilling
} from '@quaerentor/contracts'
import { Requires } from '../../access/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { ADMIN_BILLING, type AdminBilling } from '../application/admin-billing.js'

/**
 * The subscriptions and the payments as the admins see them (task 17.8): `billing.view` reads them, and nothing here changes anything. A user's page
 * holds both modes, each marked; the list holds one mode at a time. No card is there, since the service holds none, and no secret of the gateway.
 */
@Controller('admin')
@Requires(PERMISSION.BillingView)
export class BillingAdminController {
  constructor(@Inject(ADMIN_BILLING) private readonly billing: AdminBilling) {}

  @Post('billing/search')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  search(@Body(new ZodValidationPipe(billingSearchSchema)) search: BillingSearch): Answer<BillingList> {
    return this.billing.search(search)
  }

  @Post('billing/payments/search')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  payments(@Body(new ZodValidationPipe(paymentSearchSchema)) search: PaymentSearch): Answer<PaymentList> {
    return this.billing.searchPayments(search)
  }

  @Get('billing/totals')
  @Header('Cache-Control', 'no-store')
  totals(): Answer<BillingTotals> {
    return this.billing.totals()
  }

  @Get('users/:userId/billing')
  @Header('Cache-Control', 'no-store')
  ofUser(@Param('userId', new ParseUUIDPipe()) userId: string): Answer<UserBilling> {
    return this.billing.ofUser(userId).then((result) => {
      if (!result.ok) throw new NotFoundException('No such user')
      return result.value
    })
  }
}
