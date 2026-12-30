import { Body, Controller, Get, Inject, Put, UseGuards } from '@nestjs/common'
import {
  AUDIT_ACTION,
  AUDIT_TARGET,
  type OutletSettings,
  outletSettingsSchema,
  PERMISSION
} from '@quaerentor/contracts'
import type { Clock } from '@quaerentor/kernel'
import { Audited, type AuditedCall, type AuditedTarget, Requires } from '../../access/index.js'
import { SignedIn } from '../../accounts/index.js'
import { type Answer, CLOCK, ZodValidationPipe } from '../../nest/index.js'
import type { OutletSettingsStore } from '../application/outlet-settings.js'
import { OUTLET_SETTINGS } from '../application/tokens.js'

/** The switch as the API names it; declared here so that the decorators' metadata of these routes names no imported type. */
interface Switch {
  readonly botsTakeSources: boolean
}

/** The switch as the store holds it now. */
const settingsOf = (store: OutletSettingsStore): Promise<Switch> =>
  store.botsTakeSources().then((botsTakeSources) => ({ botsTakeSources }))

/** What the audit log keeps of a change of the switch: the value it has now. */
export const takeAudited = ({ answer }: AuditedCall): AuditedTarget => ({
  type: AUDIT_TARGET.Outlet,
  id: null,
  change: { ...(answer as OutletSettings) }
})

/** The service's one switch of the bots' taking of new sources (28.8), for the admin area: read by those who see the search, changed with `outlets.manage`. */
@Controller('admin/outlet-settings')
export class OutletSettingsController {
  constructor(
    @Inject(OUTLET_SETTINGS) private readonly store: OutletSettingsStore,
    @Inject(CLOCK) private readonly clock: Clock
  ) {}

  @Get()
  @Requires(PERMISSION.LibraryManage, PERMISSION.OutletsManage)
  read(): Answer<Switch> {
    return settingsOf(this.store)
  }

  @Put()
  @Requires(PERMISSION.OutletsManage)
  @Audited(AUDIT_ACTION.OutletsTakeSources, takeAudited)
  save(@Body(new ZodValidationPipe(outletSettingsSchema)) body: Switch): Answer<Switch> {
    return this.store.save(body.botsTakeSources, this.clock.now()).then(() => settingsOf(this.store))
  }
}

/** The same switch read by any signed-in user, for the checkbox of a bot's sources, which says when the service's switch is off. */
@Controller('outlet-settings')
@UseGuards(SignedIn)
export class OutletSettingsReadController {
  constructor(@Inject(OUTLET_SETTINGS) private readonly store: OutletSettingsStore) {}

  @Get()
  read(): Answer<Switch> {
    return settingsOf(this.store)
  }
}
