import { Body, Controller, Get, Inject, Put, UseGuards } from '@nestjs/common'
import {
  AUDIT_ACTION,
  AUDIT_TARGET,
  type OutletSettings,
  outletSettingsSchema,
  PERMISSION
} from '@quaerentor/contracts'
import type { Clock } from '@quaerentor/kernel'
import { Audited, type AuditedCall, Requires } from '../../access/index.js'
import { SignedIn } from '../../accounts/index.js'
import { CLOCK, ZodValidationPipe } from '../../nest/index.js'
import type { OutletSettingsStore } from '../application/outlet-settings.js'
import { OUTLET_SETTINGS } from '../application/tokens.js'

/** The service's one switch of the bots' taking of new sources (28.8), for the admin area: read by those who see the search, changed with `outlets.manage`. */
@Controller('admin/outlet-settings')
export class OutletSettingsController {
  constructor(
    @Inject(OUTLET_SETTINGS) private readonly store: OutletSettingsStore,
    @Inject(CLOCK) private readonly clock: Clock
  ) {}

  @Get()
  @Requires(PERMISSION.LibraryManage, PERMISSION.OutletsManage)
  async read(): Promise<OutletSettings> {
    return { botsTakeSources: await this.store.botsTakeSources() }
  }

  @Put()
  @Requires(PERMISSION.OutletsManage)
  @Audited(AUDIT_ACTION.OutletsTakeSources, ({ answer }: AuditedCall) => ({
    type: AUDIT_TARGET.Outlet,
    id: null,
    change: { ...(answer as OutletSettings) }
  }))
  async save(@Body(new ZodValidationPipe(outletSettingsSchema)) body: OutletSettings): Promise<OutletSettings> {
    await this.store.save(body.botsTakeSources, this.clock.now())
    return { botsTakeSources: await this.store.botsTakeSources() }
  }
}

/** The same switch read by any signed-in user, for the checkbox of a bot's sources, which says when the service's switch is off. */
@Controller('outlet-settings')
@UseGuards(SignedIn)
export class OutletSettingsReadController {
  constructor(@Inject(OUTLET_SETTINGS) private readonly store: OutletSettingsStore) {}

  @Get()
  async read(): Promise<OutletSettings> {
    return { botsTakeSources: await this.store.botsTakeSources() }
  }
}
