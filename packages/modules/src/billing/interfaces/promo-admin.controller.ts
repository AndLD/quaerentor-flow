import {
  Body,
  ConflictException,
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Put
} from '@nestjs/common'
import {
  type AdminPromoCodes,
  API_ERROR_CODE,
  AUDIT_ACTION,
  AUDIT_TARGET,
  type ChangePromoCode,
  changePromoCodeSchema,
  type CreatePromoCode,
  createPromoCodeSchema,
  PERMISSION,
  type PromoCodeChanged
} from '@quaerentor/contracts'
import { Audited, Requires } from '../../access/index.js'
import { CurrentUser, type User } from '../../accounts/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { PROMO_CODES, type PromoCodes } from '../application/promo-codes.js'

/**
 * The promo codes in the admin area (task 17.5): `promos.manage` reads, makes and changes them, and each making and change is a line of the audit
 * log. The codes are never deleted: one that must stop is switched off, so that its uses stay counted.
 */
@Controller('admin/promo-codes')
@Requires(PERMISSION.PromosManage)
export class AdminPromoCodesController {
  constructor(@Inject(PROMO_CODES) private readonly promos: PromoCodes) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(): Answer<AdminPromoCodes> {
    return this.promos.list()
  }

  @Post()
  @HttpCode(200)
  @Audited(AUDIT_ACTION.PromoCodeCreate, ({ body }) => ({
    type: AUDIT_TARGET.PromoCode,
    id: null,
    change: { ...(body as CreatePromoCode) }
  }))
  create(
    @Body(new ZodValidationPipe(createPromoCodeSchema)) input: CreatePromoCode,
    @CurrentUser() admin: User
  ): Answer<PromoCodeChanged> {
    return this.promos.create(input, admin.id).then((result) => {
      if (!result.ok) {
        throw new ConflictException({
          code: API_ERROR_CODE.PromoCodeExists,
          message: 'A promo code of that name exists'
        })
      }
      return { code: result.value }
    })
  }

  @Put(':promoCodeId')
  @Audited(AUDIT_ACTION.PromoCodeChange, ({ params, body }) => ({
    type: AUDIT_TARGET.PromoCode,
    id: params['promoCodeId'] ?? null,
    change: { ...(body as ChangePromoCode) }
  }))
  change(
    @Param('promoCodeId', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(changePromoCodeSchema)) change: ChangePromoCode
  ): Answer<PromoCodeChanged> {
    return this.promos.change(id, change).then((code) => {
      if (code === null) throw new NotFoundException('No such promo code')
      return { code }
    })
  }
}
