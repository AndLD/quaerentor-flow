import { Body, Controller, Get, Header, Inject, NotFoundException, Put } from '@nestjs/common'
import {
  type AdminBuying,
  AUDIT_ACTION,
  AUDIT_TARGET,
  PERMISSION,
  type SetBuying,
  setBuyingSchema
} from '@quaerentor/contracts'
import { Audited, Requires } from '../../access/index.js'
import { CurrentUser, type User } from '../../accounts/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { BUYING_SWITCH, type BuyingSwitch } from '../application/buying-switch.js'

/**
 * The switch of buying in the admin area (task 17.3): `buying.manage` reads and sets it, and each setting is a line of the audit log. It holds at
 * once, with no deployment.
 */
@Controller('admin/billing/buying')
@Requires(PERMISSION.BuyingManage)
export class AdminBuyingController {
  constructor(@Inject(BUYING_SWITCH) private readonly buying: BuyingSwitch) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  read(): Answer<AdminBuying> {
    return this.buying.forAdmin()
  }

  @Put()
  @Header('Cache-Control', 'no-store')
  @Audited(AUDIT_ACTION.BuyingSet, ({ body }) => ({
    type: AUDIT_TARGET.Buying,
    id: null,
    change: { ...(body as SetBuying) }
  }))
  set(
    @Body(new ZodValidationPipe(setBuyingSchema)) setting: SetBuying,
    @CurrentUser() admin: User
  ): Answer<AdminBuying> {
    return this.buying.set(setting, admin.id).then((result) => {
      if (!result.ok) throw new NotFoundException('No such tag')
      return result.value
    })
  }
}
