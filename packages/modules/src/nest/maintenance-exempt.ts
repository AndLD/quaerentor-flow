import { SetMetadata } from '@nestjs/common'

const EXEMPT = 'maintenanceExempt'

/**
 * Marks a route that the maintenance mode does not close to changes (task 14.6): the sign-in of an admin, who must always get in to switch the
 * mode off, and what other services call. The routes of the admin area need no mark: the mode never closes them.
 */
export const MaintenanceExempt = (): MethodDecorator & ClassDecorator => SetMetadata(EXEMPT, true)

/** Whether a handler, or else its controller, carries the mark of `MaintenanceExempt`. */
export function isMaintenanceExempt(controller: object, handler: object): boolean {
  return (Reflect.getMetadata(EXEMPT, handler) ?? Reflect.getMetadata(EXEMPT, controller)) === true
}
