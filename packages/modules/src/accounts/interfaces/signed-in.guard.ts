import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Inject,
  Injectable,
  UnauthorizedException
} from '@nestjs/common'
import { SESSIONS, type Sessions } from '../application/sessions.js'
import type { User } from '../domain/user.js'
import { rethrowAsHttp } from './identity-error.js'
import { type CookieRequest, sessionSecretOf } from './session-cookie.js'

interface SignedInRequest extends CookieRequest {
  user?: User
}

/** Lets through a request of a signed-in user only, and puts the user on it for `@CurrentUser()`. */
@Injectable()
export class SignedIn implements CanActivate {
  constructor(@Inject(SESSIONS) private readonly sessions: Sessions) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<SignedInRequest>()
    const user = await this.sessions.userOf(sessionSecretOf(request)).catch(rethrowAsHttp)
    if (user === null) throw new UnauthorizedException('Not signed in')
    request.user = user
    return true
  }
}

/** The signed-in user of a request that `SignedIn` let through. */
export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): User =>
    context.switchToHttp().getRequest<Required<SignedInRequest>>().user
)
