import { Body, Controller, Get, Header, Inject, Put } from '@nestjs/common'
import {
  type AdminTrial,
  AUDIT_ACTION,
  AUDIT_TARGET,
  PERMISSION,
  type SetTrial,
  setTrialSchema
} from '@quaerentor/contracts'
import { Audited, Requires } from '../../access/index.js'
import { CurrentUser, type User } from '../../accounts/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { TRIALS, type Trials } from '../application/trials.js'

/** The length of the trial in the admin area (task 17.4): `buying.manage` reads and sets it, each setting is a line of the audit log, and a trial that runs keeps its end. */
@Controller('admin/billing/trial')
@Requires(PERMISSION.BuyingManage)
export class AdminTrialController {
  constructor(@Inject(TRIALS) private readonly trials: Trials) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  read(): Answer<AdminTrial> {
    return this.trials.forAdmin()
  }

  @Put()
  @Header('Cache-Control', 'no-store')
  @Audited(AUDIT_ACTION.TrialSet, ({ body }) => ({
    type: AUDIT_TARGET.Buying,
    id: null,
    change: { ...(body as SetTrial) }
  }))
  set(@Body(new ZodValidationPipe(setTrialSchema)) { days }: SetTrial, @CurrentUser() admin: User): Answer<AdminTrial> {
    return this.trials.setDays(days, admin.id)
  }
}
