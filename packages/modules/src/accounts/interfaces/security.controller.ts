import { NOTIFICATION_KIND } from '@quaerentor/kernel'
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Logger,
  NotFoundException,
  Param,
  Post,
  Req,
  Res,
  UseGuards
} from '@nestjs/common'
import {
  type AccountSecurity as AccountSecurityAnswer,
  type ActiveSessions,
  type AddPassword,
  addPasswordSchema,
  type AuthenticatorCode,
  authenticatorCodeSchema,
  type AuthenticatorSecret,
  type Changed,
  type PasswordProof,
  passwordProofSchema,
  type SignedOut
} from '@quaerentor/contracts'
import { Tells, type Answer, ZodValidationPipe } from '../../nest/index.js'
import type { EndedSessions } from '../application/access-tokens.js'
import { ACCOUNT_SECURITY, type AccountSecurity } from '../application/account-security.js'
import { SESSIONS, type Sessions } from '../application/sessions.js'
import type { User } from '../domain/user.js'
import { rethrowAccountError } from './account-error.js'
import { callerOf } from './caller.js'
import type { CookieRequest, CookieResponse } from './session-cookie.js'
import { clearSessionCookie, sessionSecretOf, setSessionCookie } from './session-cookie.js'
import { CurrentUser, SignedIn } from './signed-in.guard.js'

const SIGNED_OUT = { signedOut: true } as const
const CHANGED = { changed: true } as const

/**
 * The security of the signed-in user's account (task 12.17): the routes `listSessions`, `endSession` and `endAllSessions`, and those of the
 * ways to sign in, `getAccountSecurity` to `unlinkGoogle`. Their bodies hold a password or a code, and one answer a secret, so none is ever
 * logged.
 */
@Controller('account')
@UseGuards(SignedIn)
export class SecurityController {
  private readonly logger = new Logger(SecurityController.name)

  constructor(
    @Inject(SESSIONS) private readonly sessions: Sessions,
    @Inject(ACCOUNT_SECURITY) private readonly security: AccountSecurity
  ) {}

  @Get('security')
  read(@CurrentUser() user: User, @Req() request: CookieRequest): Answer<AccountSecurityAnswer> {
    return this.security.read(callerOf(user, request)).catch(rethrowAccountError)
  }

  @Post('authenticator')
  @HttpCode(200)
  startAuthenticator(
    @CurrentUser() user: User,
    @Req() request: CookieRequest,
    @Body(new ZodValidationPipe(passwordProofSchema)) { password }: PasswordProof
  ): Answer<AuthenticatorSecret> {
    return this.security
      .startAuthenticator(callerOf(user, request), password)
      .then((secret) => ({ secret }), rethrowAccountError)
  }

  @Post('authenticator/confirm')
  @Tells(NOTIFICATION_KIND.MfaEnabled)
  @HttpCode(200)
  confirmAuthenticator(
    @CurrentUser() user: User,
    @Req() request: CookieRequest,
    @Body(new ZodValidationPipe(authenticatorCodeSchema)) { code }: AuthenticatorCode
  ): Answer<Changed> {
    return this.security.confirmAuthenticator(callerOf(user, request), code).then(() => CHANGED, rethrowAccountError)
  }

  @Post('authenticator/off')
  @Tells(NOTIFICATION_KIND.MfaDisabled)
  @HttpCode(200)
  turnOffAuthenticator(
    @CurrentUser() user: User,
    @Req() request: CookieRequest,
    @Body(new ZodValidationPipe(passwordProofSchema)) { password }: PasswordProof
  ): Answer<Changed> {
    return this.security
      .turnOffAuthenticator(callerOf(user, request), password)
      .then(() => CHANGED, rethrowAccountError)
  }

  @Post('sign-in-methods/password')
  @Tells(NOTIFICATION_KIND.PasswordChanged)
  @HttpCode(200)
  addPassword(
    @CurrentUser() user: User,
    @Req() request: CookieRequest,
    @Body(new ZodValidationPipe(addPasswordSchema)) { password }: AddPassword,
    @Res({ passthrough: true }) response: CookieResponse
  ): Answer<Changed> {
    return this.security
      .addPassword(callerOf(user, request), password, request.headers['user-agent']?.toString())
      .then(({ opened, ended }) => {
        setSessionCookie(response, opened.secret, opened.expiresAt)
        this.warnOf(ended)
        return CHANGED
      }, rethrowAccountError)
  }

  @Delete('sign-in-methods/google')
  @Tells(NOTIFICATION_KIND.GoogleUnlinked)
  unlinkGoogle(@CurrentUser() user: User, @Req() request: CookieRequest): Answer<Changed> {
    return this.security.unlinkGoogle(callerOf(user, request)).then((ended) => {
      this.warnOf(ended)
      return CHANGED
    }, rethrowAccountError)
  }

  @Get('sessions')
  listSessions(@CurrentUser() user: User, @Req() request: CookieRequest): Answer<ActiveSessions> {
    return this.sessions.list(sessionSecretOf(request), user.id).then((sessions) => ({
      sessions: sessions.map(({ createdAt, lastUsedAt, ...session }) => ({
        ...session,
        createdAt: createdAt.toISOString(),
        lastUsedAt: lastUsedAt.toISOString()
      }))
    }))
  }

  @Delete('sessions/:sessionId')
  endSession(
    @CurrentUser() user: User,
    @Param('sessionId') sessionId: string,
    @Req() request: CookieRequest,
    @Res({ passthrough: true }) response: CookieResponse
  ): Answer<SignedOut> {
    return this.sessions.list(sessionSecretOf(request), user.id).then(async (listed) => {
      const session = listed.find(({ id }) => id === sessionId)
      if (session === undefined) throw new NotFoundException('No such session')
      this.warnOf(await this.sessions.end(user.id, [session.id]))
      if (session.current) clearSessionCookie(response)
      return SIGNED_OUT
    })
  }

  @Delete('sessions')
  @Tells(NOTIFICATION_KIND.SignedOutEverywhere)
  endAllSessions(@CurrentUser() user: User, @Res({ passthrough: true }) response: CookieResponse): Answer<SignedOut> {
    return this.sessions.end(user.id).then((ended) => {
      this.warnOf(ended)
      clearSessionCookie(response)
      return SIGNED_OUT
    })
  }

  /** The tokens the provider did not take back end by themselves within the life of an access token; the sessions are over here already. */
  private warnOf({ unrevoked }: EndedSessions): void {
    if (unrevoked > 0) this.logger.warn(`The tokens of ${String(unrevoked)} ended sessions were not revoked`)
  }
}
