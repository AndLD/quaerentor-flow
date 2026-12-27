import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  SetMetadata
} from '@nestjs/common'
import { PATH_METADATA } from '@nestjs/common/constants.js'
import { API_ERROR_CODE, type Permission } from '@quaerentor/contracts'
import { SESSIONS, SignedIn, sessionSecretOf, type CookieRequest, type Sessions } from '../../accounts/index.js'
import type { User } from '../../accounts/index.js'
import { ACCESS_CONTROL, type AccessControl } from '../application/access-control.js'

const REQUIRED = 'requiredPermissions'

/** The first segment of the paths of the admin area: every route under it names its permission, or is refused. */
export const ADMIN_PATH = 'admin'

/** The permission a route needs; a route that names several lets in a user who holds any one of them. */
export const Requires = (permission: Permission, ...more: readonly Permission[]): MethodDecorator & ClassDecorator =>
  SetMetadata(REQUIRED, [permission, ...more])

interface PermittedRequest {
  permissions?: readonly Permission[]
}

export const heldPermissionsFrom = (_data: unknown, context: ExecutionContext): readonly Permission[] =>
  context.switchToHttp().getRequest<PermittedRequest>().permissions ?? []

/** The permissions of the admin of a request, as the guard read them for it; none on a route that names no permission. */
export const HeldPermissions = createParamDecorator(heldPermissionsFrom)

/** The permissions a handler of a controller names, by `@Requires` on the handler or else on its controller; none when neither names one. */
export function requiredOf(controller: object, handler: object): readonly Permission[] {
  const named: unknown = Reflect.getMetadata(REQUIRED, handler) ?? Reflect.getMetadata(REQUIRED, controller)
  return Array.isArray(named) ? (named as Permission[]) : []
}

const pathsOf = (target: object): readonly string[] => {
  const path: unknown = Reflect.getMetadata(PATH_METADATA, target)
  const paths = (Array.isArray(path) ? path : [path]).filter((each): each is string => typeof each === 'string')
  return paths.length > 0 ? paths : ['']
}

/** The paths that a route is served at, each as its segments: the controller's joined with the handler's. */
export const routeSegmentsOf = (controller: object, handler: object): readonly (readonly string[])[] =>
  pathsOf(controller).flatMap((base) =>
    pathsOf(handler).map((path) => `${base}/${path}`.split('/').filter((segment) => segment.length > 0))
  )

/**
 * Whether a route is under the admin area: any of the paths its controller and its handler join into starts with it. Routes are not
 * mounted by `RouterModule` in this API; a module mounted under `admin` that way would not be seen here.
 */
export function isAdminRoute(controller: object, handler: object): boolean {
  return pathsOf(controller).some((base) =>
    pathsOf(handler).some((path) => {
      const [first = ''] = `${base}/${path}`.split('/').filter((segment) => segment.length > 0)
      return first.toLowerCase() === ADMIN_PATH
    })
  )
}

const secondFactorRequired = (): ForbiddenException =>
  new ForbiddenException({
    code: API_ERROR_CODE.SecondFactorRequired,
    message: 'The admin area accepts only a session that passed the challenge of the authenticator app'
  })

const missing = (): ForbiddenException =>
  new ForbiddenException({
    code: API_ERROR_CODE.PermissionMissing,
    message: 'The route needs a permission that no role of the account gives'
  })

/**
 * The guard of every route of the API (record 0005), set for the whole application: a route that names a permission (`@Requires`) lets in a
 * signed-in user who holds it by one of their roles, read from the store at this request; a route of the admin area that names none is
 * refused, so that a handler written without its permission is closed, not open.
 */
@Injectable()
export class Permitted implements CanActivate {
  constructor(
    @Inject(ACCESS_CONTROL) private readonly access: AccessControl,
    private readonly signedIn: SignedIn,
    @Inject(SESSIONS) private readonly sessions: Sessions
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true
    const controller = context.getClass()
    const handler = context.getHandler()
    const required = requiredOf(controller, handler)
    if (required.length === 0) {
      if (isAdminRoute(controller, handler)) throw missing()
      return true
    }
    await this.signedIn.canActivate(context)
    const { user } = context.switchToHttp().getRequest<{ user: User }>()
    const held = await this.access.permissionsOf(user.id)
    if (!required.some((permission) => held.includes(permission))) throw missing()
    context.switchToHttp().getRequest<PermittedRequest>().permissions = held
    // Cognito asks no second factor of a sign-in with Google, so the session must have passed it itself (record 0005)
    const request = context.switchToHttp().getRequest<CookieRequest>()
    if (!(await this.sessions.hasSecondFactor(sessionSecretOf(request)))) throw secondFactorRequired()
    return true
  }
}
