import {
  type ArgumentsHost,
  Body,
  Catch,
  Controller,
  Delete,
  type ExceptionFilter,
  ForbiddenException,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Put,
  UseFilters
} from '@nestjs/common'
import {
  type AdminTestPayments,
  API_ERROR_CODE,
  type ApiError,
  type ApiErrorCode,
  AUDIT_ACTION,
  AUDIT_TARGET,
  type ChangeSubscription,
  changeSubscriptionSchema,
  type Checkout,
  type CustomerPage,
  PERMISSION,
  type SendTestEvent,
  sendTestEventSchema,
  type StartTestCheckout,
  startTestCheckoutSchema
} from '@quaerentor/contracts'
import { Audited, Requires } from '../../access/index.js'
import { CurrentUser, type User } from '../../accounts/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { TEST_PAYMENTS, type TestPayments } from '../application/test-payments.js'
import { answerOf } from './billing.controller.js'
import { trialAnswerOf } from './trial.controller.js'

interface Reply {
  status(code: number): { json(body: ApiError): void }
}

/**
 * The page of test payments is not there for anyone without `billing.test` (17.15): the refusal of the missing permission is told as "not found",
 * so that a user or another admin learns nothing of it. Every other refusal of the guard (the second factor) is told as it is.
 */
@Catch(ForbiddenException)
export class NotFoundWithoutPermission implements ExceptionFilter {
  catch(exception: ForbiddenException, host: ArgumentsHost): void {
    const response = exception.getResponse()
    const named = typeof response === 'object' && 'code' in response ? response.code : undefined
    const code = Object.values(API_ERROR_CODE).find((known): known is ApiErrorCode => known === named)
    const reply = host.switchToHttp().getResponse<Reply>()
    if (code === API_ERROR_CODE.PermissionMissing) {
      reply.status(HttpStatus.NOT_FOUND).json({ code: API_ERROR_CODE.NotFound, message: 'Not found' })
      return
    }
    reply.status(HttpStatus.FORBIDDEN).json({ code: code ?? API_ERROR_CODE.RequestRefused, message: exception.message })
  }
}

/** What the log keeps of each action: the admin's own test payments, and what was asked. */
const ownTest =
  (change?: (body: unknown) => Record<string, unknown>) =>
  ({ body }: { body: unknown }) => ({
    type: AUDIT_TARGET.TestPayments,
    id: null,
    ...(change !== undefined && { change: change(body) })
  })

/**
 * The page of test payments of the admin area (task 17.15): `billing.test` buys, changes, cancels and ends plans in the gateway's test store, for
 * the admin's own account and whatever the switch of buying says, and sends what a test card cannot bring. Each action is a line of the audit log.
 * Nothing here reaches the live store, and no route of a user reaches the test store.
 */
@Controller('admin/billing/test')
@Requires(PERMISSION.BillingTest)
@UseFilters(NotFoundWithoutPermission)
export class TestPaymentsController {
  constructor(@Inject(TEST_PAYMENTS) private readonly payments: TestPayments) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  read(@CurrentUser() admin: User): Answer<AdminTestPayments> {
    return this.payments.view(admin.id)
  }

  @Post('checkout')
  @HttpCode(200)
  @Audited(AUDIT_ACTION.TestCheckout, ownTest((body) => ({ ...(body as StartTestCheckout) })))
  checkout(
    @CurrentUser() admin: User,
    @Body(new ZodValidationPipe(startTestCheckoutSchema)) asked: StartTestCheckout
  ): Answer<Checkout> {
    return this.payments.checkout({ id: admin.id, email: admin.email }, asked).then(answerOf)
  }

  @Put('subscription')
  @Audited(AUDIT_ACTION.TestChange, ownTest((body) => ({ ...(body as ChangeSubscription) })))
  change(
    @CurrentUser() admin: User,
    @Body(new ZodValidationPipe(changeSubscriptionSchema)) plan: ChangeSubscription
  ): Answer<AdminTestPayments> {
    return this.payments.change(admin.id, plan).then(answerOf)
  }

  @Delete('subscription')
  @Audited(AUDIT_ACTION.TestCancel, ownTest())
  cancel(@CurrentUser() admin: User): Answer<AdminTestPayments> {
    return this.payments.cancel(admin.id).then(answerOf)
  }

  @Post('customer-page')
  @HttpCode(200)
  @Audited(AUDIT_ACTION.TestCustomerPage, ownTest())
  @Header('Cache-Control', 'no-store')
  customerPage(@CurrentUser() admin: User): Answer<CustomerPage> {
    return this.payments.customerPage(admin.id).then(answerOf)
  }

  @Post('end')
  @HttpCode(200)
  @Audited(AUDIT_ACTION.TestEnd, ownTest())
  end(@CurrentUser() admin: User): Answer<AdminTestPayments> {
    return this.payments.end(admin.id)
  }

  @Post('events')
  @HttpCode(200)
  @Audited(AUDIT_ACTION.TestEvent, ownTest((body) => ({ ...(body as SendTestEvent) })))
  sendEvent(
    @CurrentUser() admin: User,
    @Body(new ZodValidationPipe(sendTestEventSchema)) asked: SendTestEvent
  ): Answer<AdminTestPayments> {
    return this.payments.sendEvent(admin.id, asked.kind).then(answerOf)
  }

  @Post('trial')
  @HttpCode(200)
  @Audited(AUDIT_ACTION.TestTrial, ownTest())
  startTrial(@CurrentUser() admin: User): Answer<AdminTestPayments> {
    return this.payments
      .startTrial(admin.id)
      .then(trialAnswerOf)
      .then(() => this.payments.view(admin.id))
  }
}
