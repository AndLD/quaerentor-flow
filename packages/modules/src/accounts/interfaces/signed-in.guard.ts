import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Inject,
  Injectable,
  UnauthorizedException
} from '@nestjs/common'
import { SIGN_IN, type SignIn } from '../application/sign-in.js'
import type { User } from '../domain/user.js'

interface SignedInRequest {
  readonly headers: Record<string, string | string[] | undefined>
  user?: User
}

const BEARER = /^Bearer (\S+)$/

/** Lets through a request of a signed-in user only, and puts the user on it for `@CurrentUser()`. */
@Injectable()
export class SignedIn implements CanActivate {
  constructor(@Inject(SIGN_IN) private readonly signIn: SignIn) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<SignedInRequest>()
    const header = request.headers['authorization']
    const credential = typeof header === 'string' ? BEARER.exec(header)?.[1] : undefined
    const user = await this.signIn.userOf(credential)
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
