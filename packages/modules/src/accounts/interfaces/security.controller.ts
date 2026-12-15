import { Controller, Delete, Get, Inject, Logger, NotFoundException, Param, Req, Res, UseGuards } from '@nestjs/common'
import type { ActiveSessions, SignedOut } from '@quaerentor/contracts'
import { type Answer } from '../../nest/index.js'
import type { EndedSessions } from '../application/access-tokens.js'
import { SESSIONS, type Sessions } from '../application/sessions.js'
import type { User } from '../domain/user.js'
import type { CookieRequest, CookieResponse } from './session-cookie.js'
import { clearSessionCookie, sessionSecretOf } from './session-cookie.js'
import { CurrentUser, SignedIn } from './signed-in.guard.js'

const SIGNED_OUT = { signedOut: true } as const

/** The security of the signed-in user's account (task 12.17): the routes `listSessions`, `endSession` and `endAllSessions`. */
@Controller('account')
@UseGuards(SignedIn)
export class SecurityController {
  private readonly logger = new Logger(SecurityController.name)

  constructor(@Inject(SESSIONS) private readonly sessions: Sessions) {}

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
