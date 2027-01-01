import { ConflictException, HttpException, HttpStatus, NotFoundException } from '@nestjs/common'
import { API_ERROR_CODE } from '@quaerentor/contracts'
import { PROMO_REFUSAL, type PromoRefusal } from '../application/promo-codes.js'

/** A refusal of a promo code as the routes tell it. An unknown, switched off, expired or used up code is told alike: a guess learns nothing. */
export function promoRefusal(refusal: PromoRefusal): HttpException {
  switch (refusal) {
    case PROMO_REFUSAL.Invalid:
      return new NotFoundException({ code: API_ERROR_CODE.PromoCodeInvalid, message: 'This promo code does not work' })
    case PROMO_REFUSAL.Used:
      return new ConflictException({
        code: API_ERROR_CODE.PromoCodeUsed,
        message: 'You have used this promo code already'
      })
    case PROMO_REFUSAL.TooManyGuesses:
      return new HttpException(
        { code: API_ERROR_CODE.TooManyAttempts, message: 'Too many wrong promo codes: try again in a few minutes' },
        HttpStatus.TOO_MANY_REQUESTS
      )
  }
}
