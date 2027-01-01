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
  type CustomerPage,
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
import { PROMO_REFUSAL } from '../application/promo-codes.js'
import { promoRefusal } from './promo-refusal.js'
import {
  BILLING_REFUSAL,
  type BillingRefusal,
  SUBSCRIPTIONS,
  type Subscriptions
} from '../application/subscriptions.js'

/** The refusal as the routes tell it. */
export function refusalOf(refusal: BillingRefusal): HttpException {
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
    case BILLING_REFUSAL.PlanGiven:
      return new ConflictException({
        code: API_ERROR_CODE.PlanGiven,
        message: 'The account has been given a plan as big as this one for nothing: it is not bought'
      })
    case BILLING_REFUSAL.GatewayRefused:
      return new BadGatewayException({
        code: API_ERROR_CODE.GatewayRefused,
        message: 'The payment gateway refused; nothing was changed'
      })
    case BILLING_REFUSAL.PromoInvalid:
      return promoRefusal(PROMO_REFUSAL.Invalid)
    case BILLING_REFUSAL.PromoUsed:
      return promoRefusal(PROMO_REFUSAL.Used)
    case BILLING_REFUSAL.PromoGuesses:
      return promoRefusal(PROMO_REFUSAL.TooManyGuesses)
    case BILLING_REFUSAL.DiscountActive:
      return new ConflictException({
        code: API_ERROR_CODE.DiscountActive,
        message:
          'The plan cannot be changed while a promo discount lasts; cancel it at the end of the period and buy again'
      })
  }
}

export function answerOf<T>(result: Result<T, BillingRefusal>): T {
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
  buying(@Req() request: CookieRequest): Answer<BuyingStatus> {
    return this.sessions
      .userOf(sessionSecretOf(request))
      .catch(() => null)
      .then((user) => this.subscriptions.buyingStatus(user?.access === USER_ACCESS.Active ? user.id : null))
  }

  @Post('checkout')
  @HttpCode(200)
  @UseGuards(SignedIn)
  checkout(
    @CurrentUser() user: User,
    @Body(new ZodValidationPipe(startCheckoutSchema)) { promoCode, ...plan }: StartCheckout
  ): Answer<Checkout> {
    return this.subscriptions.startCheckout({ id: user.id, email: user.email }, plan, promoCode).then(answerOf)
  }

  @Get('subscription')
  @Header('Cache-Control', 'no-store')
  @UseGuards(SignedIn)
  mine(@CurrentUser() user: User): Answer<MySubscription> {
    return this.subscriptions.mine(user.id)
  }

  @Post('customer-page')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @UseGuards(SignedIn)
  customerPage(@CurrentUser() user: User): Answer<CustomerPage> {
    return this.subscriptions.customerPage(user.id).then(answerOf)
  }

  @Put('subscription')
  @UseGuards(SignedIn)
  change(
    @CurrentUser() user: User,
    @Body(new ZodValidationPipe(changeSubscriptionSchema)) plan: ChangeSubscription
  ): Answer<MySubscription> {
    return this.subscriptions.change(user.id, plan).then(answerOf)
  }

  @Delete('subscription')
  @UseGuards(SignedIn)
  cancel(@CurrentUser() user: User): Answer<MySubscription> {
    return this.subscriptions.cancel(user.id).then(answerOf)
  }
}
