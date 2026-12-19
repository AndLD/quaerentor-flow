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
import { API_ERROR_CODE } from '@quaerentor/contracts'
import { SESSIONS, type Sessions } from '../application/sessions.js'
import { USER_ACCESS, type User } from '../domain/user.js'
import { rethrowAsHttp } from './identity-error.js'
import { type CookieRequest, sessionSecretOf } from './session-cookie.js'

interface SignedInRequest extends CookieRequest {
  user?: User
}

const WAITING_ALLOWED = 'waitingAllowed'

/** Lets an account of the waiting list through to a route too: its own record, which its waiting page reads (task 12.16). */
export const WaitingAllowed = (): MethodDecorator & ClassDecorator => SetMetadata(WAITING_ALLOWED, true)

const DELETING_ALLOWED = 'deletingAllowed'

/** Lets an account that is being deleted through to a route too: its record, its export and the cancelling of the deletion (task 12.18). */
export const DeletingAllowed = (): MethodDecorator & ClassDecorator => SetMetadata(DELETING_ALLOWED, true)

/**
 * Lets through a request of a signed-in user only, and puts the user on it for `@CurrentUser()`. An account that waits for an admin's
 * approval gets `403 awaiting_approval`, and one that is being deleted `403 account_deleting`, except on a route that allows it.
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
    if (user.access === USER_ACCESS.Blocked) {
      throw new ForbiddenException({ code: API_ERROR_CODE.AccountBlocked, message: 'An admin blocked the account' })
    }
    if (user.access === USER_ACCESS.Waiting && allowed !== true) {
      throw new ForbiddenException({
        code: API_ERROR_CODE.AwaitingApproval,
        message: 'The account waits for an admin to let it in'
      })
    }
    const deletable = this.reflector.getAllAndOverride<boolean | undefined>(DELETING_ALLOWED, [
      context.getHandler(),
      context.getClass()
    ])
    if (user.eraseAt !== null && deletable !== true) {
      throw new ForbiddenException({
        code: API_ERROR_CODE.AccountDeleting,
        message: 'The account is being deleted: it can only be exported or kept'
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
