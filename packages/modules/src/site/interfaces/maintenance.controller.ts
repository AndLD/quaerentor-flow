import {
  BadRequestException,
  ConflictException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Inject,
  Put
} from '@nestjs/common'
import {
  API_ERROR_CODE,
  AUDIT_ACTION,
  AUDIT_TARGET,
  PERMISSION,
  type MaintenanceState,
  type StartMaintenance,
  startMaintenanceSchema
} from '@quaerentor/contracts'
import { Audited, Requires } from '../../access/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import {
  MAINTENANCE_MODE,
  MAINTENANCE_REFUSAL,
  type MaintenanceMode,
  type MaintenanceRefusal
} from '../application/maintenance-mode.js'

/** The maintenance mode as everyone sees it (the route `getMaintenance`): never cached, so that a start or an end works at once. */
@Controller('site/maintenance')
export class MaintenanceController {
  constructor(@Inject(MAINTENANCE_MODE) private readonly mode: MaintenanceMode) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  read(): Answer<MaintenanceState> {
    return this.mode.state()
  }
}

/** What an answer of the use case is, or the refusal it becomes. */
function answered(outcome: MaintenanceState | MaintenanceRefusal): MaintenanceState {
  if (typeof outcome !== 'string') return outcome
  if (outcome === MAINTENANCE_REFUSAL.Time) {
    throw new BadRequestException({
      code: API_ERROR_CODE.MaintenanceTimeRefused,
      message: 'The start is in the past or more than 60 days ahead, or the end is not after the start'
    })
  }
  throw new ConflictException(
    outcome === MAINTENANCE_REFUSAL.Exists
      ? { code: API_ERROR_CODE.MaintenanceExists, message: 'A maintenance is announced or on: end or cancel it first' }
      : { code: API_ERROR_CODE.MaintenanceNone, message: 'There is no maintenance to end or cancel' }
  )
}

/** The maintenance mode in the admin area (task 14.6): start it or announce it, and end or cancel it. */
@Controller('admin/maintenance')
@Requires(PERMISSION.MaintenanceManage)
export class AdminMaintenanceController {
  constructor(@Inject(MAINTENANCE_MODE) private readonly mode: MaintenanceMode) {}

  @Put()
  @Header('Cache-Control', 'no-store')
  @Audited(AUDIT_ACTION.MaintenanceStart, ({ body }) => ({
    type: AUDIT_TARGET.Maintenance,
    id: null,
    change: body as StartMaintenance
  }))
  async start(@Body(new ZodValidationPipe(startMaintenanceSchema)) body: StartMaintenance): Promise<MaintenanceState> {
    return answered(await this.mode.start(body))
  }

  @Delete()
  @Header('Cache-Control', 'no-store')
  @Audited(AUDIT_ACTION.MaintenanceEnd, () => ({ type: AUDIT_TARGET.Maintenance, id: null }))
  async end(): Promise<MaintenanceState> {
    return answered(await this.mode.end())
  }
}
