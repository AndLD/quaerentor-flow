import { Controller, Get, Inject, Logger, NotFoundException, Query, Redirect, Req, Res } from '@nestjs/common'
import { BOT_LANGUAGE, GOOGLE_SIGN_IN_FAILED, type SignInMethods } from '@quaerentor/contracts'
import { z } from 'zod'
import { GOOGLE_SIGN_IN, type GoogleSignIn, type StartedSignIn } from '../application/federated-sign-in.js'
import type { CookieRequest } from './session-cookie.js'
import { sessionCookieOf } from './session-cookie.js'

/** The cookie that keeps a sign-in with Google between the browser's going and its coming back: only the paths of that sign-in get it. */
export const GOOGLE_FLOW_COOKIE = 'google_sign_in'

const FLOW_PATH = '/api/session/google'
/** Ten minutes to choose an account at Google. */
const FLOW_SECONDS = 600
const FLOW_ATTRIBUTES = `Path=${FLOW_PATH}; HttpOnly; Secure; SameSite=Lax`

/** The cabinet, where a sign-in goes when it was not on its way to another page. */
const CABINET = '/app'

/**
 * Cognito's answer to the first sign-in with Google of a person whose account the pre-sign-up trigger has just linked: the link holds, and
 * the same sign-in again goes through (deploy/terraform/identity/pre-sign-up).
 */
const JUST_LINKED = /already found an entry for username/i

const language = z.enum(BOT_LANGUAGE)
/** A path of this site only, so that no one sends a person on to another site through the sign-in. */
const localPath = z
  .string()
  .regex(/^\/[A-Za-z0-9/_-]*$/)
  .max(256)

const startQuery = z.object({
  locale: language.catch(BOT_LANGUAGE.Ukrainian),
  next: localPath.optional().catch(undefined)
})

const flowSchema = z.object({
  state: z.string(),
  codeVerifier: z.string(),
  locale: language,
  next: localPath.optional(),
  /** Whether the sign-in was begun again once, after Cognito's answer to an account it had just linked. */
  retried: z.boolean()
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

function flowOf({ headers }: CookieRequest): Flow | null {
  const header = headers['cookie']
  const value = typeof header === 'string' ? cookieValue(header, GOOGLE_FLOW_COOKIE) : undefined
  if (value === undefined) return null
  try {
    return flowSchema.parse(JSON.parse(Buffer.from(value, 'base64url').toString('utf8')))
  } catch {
    return null
  }
}

const cookieValue = (header: string, name: string): string | undefined =>
  header
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`))
    ?.slice(name.length + 1)

/** The sign-in with Google (the routes `getSignInMethods`, `startGoogleSignIn` and `finishGoogleSignIn`), which ends where a password's does. */
@Controller('session')
export class GoogleSignInController {
  private readonly logger = new Logger(GoogleSignInController.name)

  constructor(@Inject(GOOGLE_SIGN_IN) private readonly google: GoogleSignIn) {}

  @Get('methods')
  methods(): SignInMethods {
    return { google: this.google.enabled }
  }

  @Get('google')
  @Redirect()
  start(@Query() query: unknown, @Res({ passthrough: true }) response: CookiesResponse): Redirection {
    const { locale, next } = startQuery.parse(query ?? {})
    const started = this.google.start()
    if (started === null) throw new NotFoundException('This environment has no sign-in with Google')
    return this.send(started, { locale, ...(next !== undefined && { next }), retried: false }, response)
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
    const failed = (reason: string): Redirection => {
      this.logger.warn(`A sign-in with Google came back without a session: ${reason}`)
      response.setHeader('set-cookie', [endedFlowCookie])
      return { url: `/${flow?.locale ?? BOT_LANGUAGE.Ukrainian}/sign-in?notice=${GOOGLE_SIGN_IN_FAILED}` }
    }
    if (flow === null) return failed('its cookie is not there')
    if (!answer.success || answer.data.state !== flow.state) return failed('its state is not the one it was sent with')
    const { code, error_description: error } = answer.data
    if (code === undefined) {
      const started = error !== undefined && JUST_LINKED.test(error) && !flow.retried ? this.google.start() : null
      if (started !== null) return this.send(started, { ...flow, retried: true }, response)
      return failed(`the pool answered ${error ?? 'with no code'}`)
    }
    try {
      const { secret, expiresAt, user } = await this.google.finish(
        code,
        flow.codeVerifier,
        flow.locale,
        request.headers['user-agent']?.toString()
      )
      response.setHeader('set-cookie', [sessionCookieOf(secret, expiresAt), endedFlowCookie])
      // The person goes where they were going, in the language of their own account, as after a password
      return { url: `/${language.catch(flow.locale).parse(user.language)}${flow.next ?? CABINET}` }
    } catch (error) {
      return failed(String(error))
    }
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
