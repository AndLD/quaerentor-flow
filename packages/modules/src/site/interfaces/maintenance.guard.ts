import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
  ServiceUnavailableException
} from '@nestjs/common'
import { API_ERROR_CODE } from '@quaerentor/contracts'
import { isAdminRoute } from '../../access/index.js'
import { isMaintenanceExempt } from '../../nest/index.js'
import { MAINTENANCE_MODE, type MaintenanceMode } from '../application/maintenance-mode.js'

/** The methods that change nothing. */
const READS: readonly string[] = ['GET', 'HEAD', 'OPTIONS']

/**
 * The guard of every route of the API, for the maintenance mode (task 14.6): while it is on, a request that changes something is refused with
 * 503, but for the admin area's routes and the routes marked `@MaintenanceExempt` (the sign-in, so that an admin gets in to end the mode). What
 * only reads goes through, and the store is asked only about a request that changes.
 */
@Injectable()
export class MaintenanceGuard implements CanActivate {
  constructor(@Inject(MAINTENANCE_MODE) private readonly mode: MaintenanceMode) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true
    const { method } = context.switchToHttp().getRequest<{ method: string }>()
    if (READS.includes(method.toUpperCase())) return true
    const controller = context.getClass()
    const handler = context.getHandler()
    if (isAdminRoute(controller, handler) || isMaintenanceExempt(controller, handler)) return true
    if (!(await this.mode.isActive())) return true
    context
      .switchToHttp()
      .getResponse<{ setHeader(name: string, value: string): void }>()
      .setHeader('Retry-After', '300')
    throw new ServiceUnavailableException({
      code: API_ERROR_CODE.Maintenance,
      message: 'The service is under maintenance: changes are refused until it ends'
    })
  }
}
