import { Controller, Get, Inject, Logger, NotFoundException, Query, Redirect, Req, Res } from '@nestjs/common'
import {
  BOT_LANGUAGE,
  GOOGLE_NOTICE,
  type GoogleNotice,
  offeredLanguageSchema,
  type SignInMethods
} from '@quaerentor/contracts'
import { z } from 'zod'
import {
  GOOGLE_SIGN_IN,
  type GoogleSignIn,
  type Linking,
  LINKING,
  type StartedSignIn
} from '../application/federated-sign-in.js'
import { IDENTITY_REFUSAL, IdentityRefused } from '../application/identity-provider.js'
import { SESSIONS, type Sessions } from '../application/sessions.js'
import { SIGN_IN_DEVICES, type SignInDevices } from '../application/sign-in-devices.js'
import { deviceCookieOf } from './device-cookie.js'
import { cookieOf, type CookieRequest, sessionCookieOf, sessionSecretOf } from './session-cookie.js'

/** The cookie that keeps a sign-in with Google between the browser's going and its coming back: only the paths of that sign-in get it. */
export const GOOGLE_FLOW_COOKIE = 'google_sign_in'

const FLOW_PATH = '/api/session/google'
/** Ten minutes to choose an account at Google. */
const FLOW_SECONDS = 600
const FLOW_ATTRIBUTES = `Path=${FLOW_PATH}; HttpOnly; Secure; SameSite=Lax`

/** The page that a linking or a confirmation begins on and goes back to. */
const SECURITY_PAGE = '/app/settings/security'

/** The cabinet, where a sign-in goes when it was not on its way to another page. */
const CABINET = '/app'

/**
 * Cognito's answer to the first sign-in with Google of a person whose account the pre-sign-up trigger has just linked: the link holds, and
 * the same sign-in again goes through (deploy/terraform/identity/pre-sign-up).
 */
const JUST_LINKED = /already found an entry for username/i

// A language that people are offered: the flow must never begin an account in one that is not (task 26.1)
const language = offeredLanguageSchema
/** A path of this site only, so that no one sends a person on to another site through the sign-in. */
const localPath = z
  .string()
  .regex(/^\/[A-Za-z0-9/_-]*$/)
  .max(256)

const startQuery = z.object({
  locale: language.catch(BOT_LANGUAGE.Ukrainian),
  next: localPath.optional().catch(undefined),
  /** Links Google to the signed-in account in place of signing in (task 12.17). */
  link: z
    .literal('true')
    .transform(() => true)
    .catch(false),
  /** Confirms who is at the session, for a first password, in place of signing in (I-46). */
  confirm: z
    .literal('true')
    .transform(() => true)
    .catch(false)
})

const flowSchema = z.object({
  state: z.string(),
  codeVerifier: z.string(),
  locale: language,
  next: localPath.optional(),
  /** Whether the sign-in was begun again once, after Cognito's answer to an account it had just linked. */
  retried: z.boolean(),
  /** Whether it was begun again once, after the Google user that a password replaced, or that stood in the way of a linking, was deleted. */
  cleared: z.boolean().default(false),
  link: z.boolean().default(false),
  confirm: z.boolean().default(false)
})

type Flow = z.infer<typeof flowSchema>

const callbackQuery = z.object({
  code: z.string().optional(),
  state: z.string().optional(),
  error_description: z.string().optional()
})

/** The part of an HTTP answer that these routes write themselves: a sign-in sets the session's cookie and ends its own. */
export interface CookiesResponse {
  setHeader(name: 'set-cookie', value: string[]): void
}

interface Redirection {
  readonly url: string
}

const flowCookieOf = (flow: Flow): string =>
  `${GOOGLE_FLOW_COOKIE}=${Buffer.from(JSON.stringify(flow)).toString('base64url')}; Max-Age=${String(FLOW_SECONDS)}; ${FLOW_ATTRIBUTES}`

const endedFlowCookie = `${GOOGLE_FLOW_COOKIE}=; Max-Age=0; ${FLOW_ATTRIBUTES}`

function flowOf(request: CookieRequest): Flow | null {
  const value = cookieOf(request, GOOGLE_FLOW_COOKIE)
  if (value === undefined) return null
  try {
    return flowSchema.parse(JSON.parse(Buffer.from(value, 'base64url').toString('utf8')))
  } catch {
    return null
  }
}

/** The page that tells what came of a sign-in without a session, or of a linking or a confirmation. */
const pageOf = (flow: Flow | null, notice: GoogleNotice): Redirection => ({
  url: `/${flow?.locale ?? BOT_LANGUAGE.Ukrainian}${flow?.link === true || flow?.confirm === true ? SECURITY_PAGE : '/sign-in'}?notice=${notice}`
})

/** What the page tells when nothing came of it. */
const failureOf = (flow: Flow | null): GoogleNotice => {
  if (flow?.confirm === true) return GOOGLE_NOTICE.ConfirmFailed
  return flow?.link === true ? GOOGLE_NOTICE.LinkFailed : GOOGLE_NOTICE.Failed
}

/** The sign-in with Google (the routes `getSignInMethods`, `startGoogleSignIn` and `finishGoogleSignIn`), which ends where a password's does. */
@Controller('session')
export class GoogleSignInController {
  private readonly logger = new Logger(GoogleSignInController.name)

  constructor(
    @Inject(GOOGLE_SIGN_IN) private readonly google: GoogleSignIn,
    @Inject(SESSIONS) private readonly sessions: Pick<Sessions, 'confirm' | 'userOf'>,
    @Inject(SIGN_IN_DEVICES) private readonly devices: Pick<SignInDevices, 'seen'>
  ) {}

  @Get('methods')
  methods(): SignInMethods {
    return { google: this.google.enabled }
  }

  @Get('google')
  @Redirect()
  start(@Query() query: unknown, @Res({ passthrough: true }) response: CookiesResponse): Redirection {
    const { locale, next, link, confirm } = startQuery.parse(query ?? {})
    const started = this.google.start()
    if (started === null) throw new NotFoundException('This environment has no sign-in with Google')
    const flow = { locale, ...(next !== undefined && { next }), retried: false, cleared: false, link, confirm }
    return this.send(started, flow, response)
  }

  @Get('google/callback')
  @Redirect()
  async finish(
    @Query() query: unknown,
    @Req() request: CookieRequest,
    @Res({ passthrough: true }) response: CookiesResponse
  ): Promise<Redirection> {
    const flow = flowOf(request)
    const answer = callbackQuery.safeParse(query ?? {})
    const ended = (page: Redirection): Redirection => {
      response.setHeader('set-cookie', [endedFlowCookie])
      return page
    }
    const failed = (reason: string): Redirection => {
      this.logger.warn(`A sign-in with Google came back without a session: ${reason}`)
      return ended(pageOf(flow, failureOf(flow)))
    }
    if (flow === null) return failed('its cookie is not there')
    if (!answer.success || answer.data.state !== flow.state) return failed('its state is not the one it was sent with')
    const { code, error_description: error } = answer.data
    if (code === undefined) {
      const justLinked = error !== undefined && JUST_LINKED.test(error) && !flow.retried
      const again = justLinked ? this.again({ ...flow, retried: true }, response) : null
      return again ?? failed(`the pool answered ${error ?? 'with no code'}`)
    }
    try {
      if (flow.confirm) return ended(pageOf(flow, await this.confirm(code, flow, request)))
      if (flow.link) {
        const linking = await this.link(code, flow, request)
        const again =
          linking === LINKING.Again && !flow.cleared ? this.again({ ...flow, cleared: true }, response) : null
        if (again !== null) return again
        return ended(pageOf(flow, linking === LINKING.Linked ? GOOGLE_NOTICE.Linked : GOOGLE_NOTICE.OtherAccount))
      }
      const opened = await this.google.finish(
        code,
        flow.codeVerifier,
        flow.locale,
        request.headers['user-agent']?.toString(),
        // Cognito had just linked this Google account to the person's account, and the sign-in was begun again
        flow.retried
      )
      if (opened === null) {
        const again = flow.cleared ? null : this.again({ ...flow, cleared: true }, response)
        return again ?? failed('the Google user that a password replaced came back after it was deleted')
      }
      const { secret, expiresAt, user } = opened
      const device = await deviceCookieOf(this.devices, request, user)
      response.setHeader('set-cookie', [sessionCookieOf(secret, expiresAt), endedFlowCookie, device])
      // The person goes where they were going, in the language of their own account, as after a password
      return { url: `/${language.catch(flow.locale).parse(user.language)}${flow.next ?? CABINET}` }
    } catch (error) {
      if (error instanceof IdentityRefused && error.reason === IDENTITY_REFUSAL.GoogleUnlinked) {
        return ended(pageOf(flow, GOOGLE_NOTICE.Unlinked))
      }
      return failed(String(error))
    }
  }

  /** Confirms the request's session by a new sign-in with the Google account of its user: what the security page tells. */
  private async confirm(code: string, { codeVerifier }: Flow, request: CookieRequest): Promise<GoogleNotice> {
    const secret = sessionSecretOf(request)
    const user = await this.sessions.userOf(secret)
    if (user === null) throw new Error('no one is signed in to confirm')
    const signedInAt = await this.google.signedInAgainAt(code, codeVerifier, user)
    if (signedInAt === null) return GOOGLE_NOTICE.NotConfirmed
    if (!(await this.sessions.confirm(secret, signedInAt))) throw new Error('the sign-in was not a new one')
    return GOOGLE_NOTICE.Confirmed
  }

  /** Links Google to the account of the request's session, which the browser still has when it comes back. */
  private async link(code: string, { codeVerifier }: Flow, request: CookieRequest): Promise<Linking> {
    const user = await this.sessions.userOf(sessionSecretOf(request))
    if (user === null) throw new Error('no one is signed in to link it to')
    return this.google.link(code, codeVerifier, user)
  }

  /** The same sign-in from its beginning; nothing in an environment without Google. */
  private again(flow: Flow, response: CookiesResponse): Redirection | null {
    const started = this.google.start()
    return started === null ? null : this.send(started, flow, response)
  }

  private send(
    started: StartedSignIn,
    flow: Omit<Flow, 'state' | 'codeVerifier'>,
    response: CookiesResponse
  ): Redirection {
    response.setHeader('set-cookie', [
      flowCookieOf({ ...flow, state: started.state, codeVerifier: started.codeVerifier })
    ])
    return { url: started.url }
  }
}
