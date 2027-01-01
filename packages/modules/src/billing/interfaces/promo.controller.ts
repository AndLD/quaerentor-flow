import { Body, Controller, HttpCode, Inject, NotFoundException, Post, UseGuards } from '@nestjs/common'
import { type CheckedPromoCode, type CheckPromoCode, checkPromoCodeSchema } from '@quaerentor/contracts'
import { CurrentUser, SignedIn, type User } from '../../accounts/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { PLAN_CATALOG, type PlanCatalog } from '../application/plan-catalog.js'
import { PROMO_CODES, type PromoCodes } from '../application/promo-codes.js'
import { promoRefusal } from './promo-refusal.js'

/**
 * What a promo code does to the price of a plan, told to a signed-in user before the checkout (task 17.5): the code is checked here, on the service's
 * own page, for its rules and for this user's use of it; the gateway is asked only at the checkout. The guessing of codes is limited.
 */
@Controller('billing')
export class PromoController {
  constructor(
    @Inject(PROMO_CODES) private readonly promos: PromoCodes,
    @Inject(PLAN_CATALOG) private readonly catalog: Pick<PlanCatalog, 'currentPrice'>
  ) {}

  @Post('promo-code')
  @HttpCode(200)
  @UseGuards(SignedIn)
  check(
    @CurrentUser() user: User,
    @Body(new ZodValidationPipe(checkPromoCodeSchema)) { planId, period, code }: CheckPromoCode
  ): Answer<CheckedPromoCode> {
    return this.catalog.currentPrice(planId, period).then(async (price) => {
      if (price === null) throw new NotFoundException('No such plan or price')
      const checked = await this.promos.check(user.id, code, price)
      if (!checked.ok) throw promoRefusal(checked.error)
      return checked.value
    })
  }
}
