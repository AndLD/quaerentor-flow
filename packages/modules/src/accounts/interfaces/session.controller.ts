import { Body, Controller, Delete, ForbiddenException, HttpCode, Inject, Logger, Post, Req, Res } from '@nestjs/common'
import {
  type Account,
  API_ERROR_CODE,
  type AuthenticatorCode,
  authenticatorCodeSchema,
  type SignedOut,
  signInSchema,
  type SignIn
} from '@quaerentor/contracts'
import { type Answer, MaintenanceExempt, ZodValidationPipe } from '../../nest/index.js'
import { FAILED_SIGN_INS, type FailedSignIns, isGuessRefusal } from '../application/failed-sign-ins.js'
import { IdentityRefused } from '../application/identity-provider.js'
import { SESSIONS, type Sessions, SignInPending } from '../application/sessions.js'
import { SIGN_IN_DEVICES, type SignInDevices } from '../application/sign-in-devices.js'
import { accountAnswerOf } from './account-answer.js'
import { deviceCookieOf } from './device-cookie.js'
import { rethrowAsHttp } from './identity-error.js'
import {
  clearSessionCookie,
  cookieOf,
  type CookieRequest,
  type CookieResponse,
  ENDED_PENDING_SIGN_IN_COOKIE,
  PENDING_SIGN_IN_COOKIE,
  pendingSignInCookieOf,
  sessionCookieOf,
  sessionSecretOf
} from './session-cookie.js'

/**
 * The session of the browser (the routes `signIn`, `completeSignIn` and `signOut`). A body of these routes holds a password or a code, so none
 * is ever logged.
 */
@Controller('session')
// An admin signs in during a maintenance, to end it (task 14.6)
@MaintenanceExempt()
export class SessionController {
  private readonly logger = new Logger(SessionController.name)

  constructor(
    @Inject(SESSIONS) private readonly sessions: Sessions,
    @Inject(SIGN_IN_DEVICES) private readonly devices: SignInDevices,
    @Inject(FAILED_SIGN_INS) private readonly failures: FailedSignIns
  ) {}

  @Post()
  @HttpCode(200)
  signIn(
    @Body(new ZodValidationPipe(signInSchema)) body: SignIn,
    @Req() request: CookieRequest,
    @Res({ passthrough: true }) response: CookieResponse
  ): Answer<Account> {
    return this.sessions
      .signIn(body.email, body.password, request.headers['user-agent']?.toString())
      .then(async ({ secret, expiresAt, user }) => {
        const device = await deviceCookieOf(this.devices, request, user)
        response.setHeader('set-cookie', [sessionCookieOf(secret, expiresAt), device])
        return accountAnswerOf(user)
      })
      .catch((error: unknown) => {
        // Not awaited: the answer is the same, and as quick, for an email with an account and for one with none (I-105)
        if (error instanceof IdentityRefused && isGuessRefusal(error.reason)) void this.failures.refused(body.email)
        if (!(error instanceof SignInPending)) return rethrowAsHttp(error)
        response.setHeader('set-cookie', pendingSignInCookieOf(error.sealed))
        throw new ForbiddenException({
          code: API_ERROR_CODE.SecondFactorNeeded,
          message: 'The sign-in needs the code of the authenticator app'
        })
      })
  }

  /** A wrong code leaves the sign-in waiting, so that the person tries again; the pool ends it after too many. */
  @Post('second-factor')
  @HttpCode(200)
  completeSignIn(
    @Body(new ZodValidationPipe(authenticatorCodeSchema)) { code }: AuthenticatorCode,
    @Req() request: CookieRequest,
    @Res({ passthrough: true }) response: CookieResponse
  ): Answer<Account> {
    return this.sessions
      .completeSignIn(cookieOf(request, PENDING_SIGN_IN_COOKIE), code, request.headers['user-agent']?.toString())
      .then(async ({ secret, expiresAt, user }) => {
        const device = await deviceCookieOf(this.devices, request, user)
        response.setHeader('set-cookie', [sessionCookieOf(secret, expiresAt), ENDED_PENDING_SIGN_IN_COOKIE, device])
        return accountAnswerOf(user)
      }, rethrowAsHttp)
  }

  /** The session is over here even when the provider does not answer: its tokens are then gone from the store, and no one holds them. */
  @Delete()
  signOut(@Req() request: CookieRequest, @Res({ passthrough: true }) response: CookieResponse): Answer<SignedOut> {
    clearSessionCookie(response)
    return this.sessions.signOut(sessionSecretOf(request)).then(
      () => ({ signedOut: true as const }),
      (error: unknown) => {
        this.logger.warn(`The tokens of an ended session were not revoked: ${String(error)}`)
        return { signedOut: true as const }
      }
    )
  }
}
