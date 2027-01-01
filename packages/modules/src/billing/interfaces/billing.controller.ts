import {
  BadGatewayException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Header,
  HttpCode,
  type HttpException,
  Inject,
  NotFoundException,
  Post,
  Put,
  Req,
  UseGuards
} from '@nestjs/common'
import {
  API_ERROR_CODE,
  type BuyingStatus,
  type ChangeSubscription,
  changeSubscriptionSchema,
  type Checkout,
  type MySubscription,
  type StartCheckout,
  startCheckoutSchema
} from '@quaerentor/contracts'
import type { Result } from '@quaerentor/kernel'
import {
  type CookieRequest,
  CurrentUser,
  SESSIONS,
  type Sessions,
  sessionSecretOf,
  SignedIn,
  type User,
  USER_ACCESS
} from '../../accounts/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import {
  BILLING_REFUSAL,
  type BillingRefusal,
  SUBSCRIPTIONS,
  type Subscriptions
} from '../application/subscriptions.js'

/** The refusal as the routes tell it. */
function refusalOf(refusal: BillingRefusal): HttpException {
  switch (refusal) {
    case BILLING_REFUSAL.BuyingClosed:
      return new ForbiddenException({
        code: API_ERROR_CODE.BuyingClosed,
        message: 'Buying is not open for this account'
      })
    case BILLING_REFUSAL.SubscriptionExists:
      return new ConflictException({
        code: API_ERROR_CODE.SubscriptionExists,
        message: 'The account has a subscription already: its plan is changed instead'
      })
    case BILLING_REFUSAL.NotFound:
      return new NotFoundException('No such subscription, plan or price')
    case BILLING_REFUSAL.Busy:
      return new ConflictException({
        code: API_ERROR_CODE.SubscriptionBusy,
        message: 'The subscription is ending, or a renewal of it is tried again'
      })
    case BILLING_REFUSAL.GatewayRefused:
      return new BadGatewayException({
        code: API_ERROR_CODE.GatewayRefused,
        message: 'The payment gateway refused; nothing was changed'
      })
  }
}

function answerOf<T>(result: Result<T, BillingRefusal>): T {
  if (!result.ok) throw refusalOf(result.error)
  return result.value
}

/**
 * The subscriptions of the signed-in user (task 17.3): the checkout of a plan, the subscription, its change and its cancellation; and, open to
 * everyone, whether the caller may buy now. The web app sends the buyer to the address of the checkout that the API gives.
 */
@Controller('billing')
export class BillingController {
  constructor(
    @Inject(SUBSCRIPTIONS) private readonly subscriptions: Subscriptions,
    @Inject(SESSIONS) private readonly sessions: Sessions
  ) {}

  @Get('buying')
  @Header('Cache-Control', 'no-store')
  async buying(@Req() request: CookieRequest): Promise<BuyingStatus> {
    const user = await this.sessions.userOf(sessionSecretOf(request)).catch(() => null)
    return this.subscriptions.buyingStatus(user?.access === USER_ACCESS.Active ? user.id : null)
  }

  @Post('checkout')
  @HttpCode(200)
  @UseGuards(SignedIn)
  async checkout(
    @CurrentUser() user: User,
    @Body(new ZodValidationPipe(startCheckoutSchema)) plan: StartCheckout
  ): Promise<Checkout> {
    return answerOf(await this.subscriptions.startCheckout({ id: user.id, email: user.email }, plan))
  }

  @Get('subscription')
  @Header('Cache-Control', 'no-store')
  @UseGuards(SignedIn)
  mine(@CurrentUser() user: User): Answer<MySubscription> {
    return this.subscriptions.mine(user.id)
  }

  @Put('subscription')
  @UseGuards(SignedIn)
  async change(
    @CurrentUser() user: User,
    @Body(new ZodValidationPipe(changeSubscriptionSchema)) plan: ChangeSubscription
  ): Promise<MySubscription> {
    return answerOf(await this.subscriptions.change(user.id, plan))
  }

  @Delete('subscription')
  @UseGuards(SignedIn)
  async cancel(@CurrentUser() user: User): Promise<MySubscription> {
    return answerOf(await this.subscriptions.cancel(user.id))
  }
}
