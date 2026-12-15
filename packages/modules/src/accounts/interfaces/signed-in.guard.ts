import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  SetMetadata,
  UnauthorizedException
} from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { ACCOUNT_ACCESS, API_ERROR_CODE } from '@quaerentor/contracts'
import { SESSIONS, type Sessions } from '../application/sessions.js'
import type { User } from '../domain/user.js'
import { rethrowAsHttp } from './identity-error.js'
import { type CookieRequest, sessionSecretOf } from './session-cookie.js'

interface SignedInRequest extends CookieRequest {
  user?: User
}

const WAITING_ALLOWED = 'waitingAllowed'

/** Lets an account of the waiting list through to a route too: its own record, which its waiting page reads (task 12.16). */
export const WaitingAllowed = (): MethodDecorator & ClassDecorator => SetMetadata(WAITING_ALLOWED, true)

/**
 * Lets through a request of a signed-in user only, and puts the user on it for `@CurrentUser()`. An account that waits for an admin's
 * approval gets `403 awaiting_approval`, except on a route that allows it.
 */
@Injectable()
export class SignedIn implements CanActivate {
  constructor(
    @Inject(SESSIONS) private readonly sessions: Sessions,
    private readonly reflector: Reflector
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<SignedInRequest>()
    const user = await this.sessions.userOf(sessionSecretOf(request)).catch(rethrowAsHttp)
    if (user === null) throw new UnauthorizedException('Not signed in')
    const allowed = this.reflector.getAllAndOverride<boolean | undefined>(WAITING_ALLOWED, [
      context.getHandler(),
      context.getClass()
    ])
    if (user.access === ACCOUNT_ACCESS.Waiting && allowed !== true) {
      throw new ForbiddenException({
        code: API_ERROR_CODE.AwaitingApproval,
        message: 'The account waits for an admin to let it in'
      })
    }
    request.user = user
    return true
  }
}

/** The signed-in user of a request that `SignedIn` let through. */
export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): User =>
    context.switchToHttp().getRequest<Required<SignedInRequest>>().user
)
