import { Body, Controller, Delete, HttpCode, Inject, Logger, Post, Req, Res } from '@nestjs/common'
import { type Account, type SignedOut, signInSchema, type SignIn } from '@quaerentor/contracts'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { SESSIONS, type Sessions } from '../application/sessions.js'
import { accountAnswerOf } from './account-answer.js'
import { rethrowAsHttp } from './identity-error.js'
import {
  clearSessionCookie,
  type CookieRequest,
  type CookieResponse,
  sessionSecretOf,
  setSessionCookie
} from './session-cookie.js'

/** The session of the browser (the routes `signIn` and `signOut`). A body of these routes holds a password, so none is ever logged. */
@Controller('session')
export class SessionController {
  private readonly logger = new Logger(SessionController.name)

  constructor(@Inject(SESSIONS) private readonly sessions: Sessions) {}

  @Post()
  @HttpCode(200)
  signIn(
    @Body(new ZodValidationPipe(signInSchema)) body: SignIn,
    @Req() request: CookieRequest,
    @Res({ passthrough: true }) response: CookieResponse
  ): Answer<Account> {
    return this.sessions
      .signIn(body.email, body.password, request.headers['user-agent']?.toString())
      .then(({ secret, expiresAt, user }) => {
        setSessionCookie(response, secret, expiresAt)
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
