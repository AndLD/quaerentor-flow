import { Controller, HttpCode, Inject, NotFoundException, Param, Post } from '@nestjs/common'
import {
  type AuthenticatorReset,
  AUDIT_ACTION,
  AUDIT_TARGET,
  PERMISSION,
  type UserSignedOut
} from '@quaerentor/contracts'
import { NOTIFICATION_KIND } from '@quaerentor/kernel'
import type { Result } from '@quaerentor/kernel'
import { Audited, type AuditedCall, type AuditedTarget, Requires } from '../../access/index.js'
import { rethrowAccountError } from '../../accounts/index.js'
import { type Answer, TELL_TO, Tells } from '../../nest/index.js'
import type { UserAdminRefusal } from '../application/user-admin.js'
import { USER_SECURITY, type UserSecurity } from '../application/user-security.js'
import { z } from 'zod'

const uuid = z.uuid()

/** An id of the path, or 404 for one that cannot be an id. */
function idOf(value: string): string {
  if (!uuid.safeParse(value).success) throw new NotFoundException('No such user')
  return value
}

/** Nothing when the action was done, or the 404 of a user who is not there. */
function done(result: Result<void, UserAdminRefusal>): void {
  if (!result.ok) throw new NotFoundException('No such user')
}

const userAudited = ({ params }: AuditedCall): AuditedTarget => ({
  type: AUDIT_TARGET.User,
  id: params['userId'] ?? null
})

/** What an admin does to a user's sign-in (task 13.11): every route needs `users.security`. */
@Controller('admin/users')
@Requires(PERMISSION.UsersSecurity)
export class UserSecurityController {
  constructor(@Inject(USER_SECURITY) private readonly security: UserSecurity) {}

  @Post(':userId/sign-out')
  @HttpCode(200)
  @Tells(NOTIFICATION_KIND.SignedOutEverywhere, TELL_TO.Subject)
  @Audited(AUDIT_ACTION.UserSignOut, userAudited)
  signOut(@Param('userId') userId: string): Answer<UserSignedOut> {
    return this.security.signOutEverywhere(idOf(userId)).then((result) => {
      done(result)
      return { signedOut: true as const }
    }, rethrowAccountError)
  }

  @Post(':userId/reset-authenticator')
  @HttpCode(200)
  @Tells(NOTIFICATION_KIND.MfaDisabled, TELL_TO.Subject)
  @Audited(AUDIT_ACTION.UserResetAuthenticator, userAudited)
  resetAuthenticator(@Param('userId') userId: string): Answer<AuthenticatorReset> {
    return this.security.resetAuthenticator(idOf(userId)).then((result) => {
      done(result)
      return { reset: true as const }
    }, rethrowAccountError)
  }
}
