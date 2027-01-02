import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common'
import { API_ERROR_CODE, type ApiError, type ApiErrorCode } from '@quaerentor/contracts'
import {
  type Clock,
  type ErrorReporter,
  failureKindOf,
  INCIDENT_SOURCE,
  type IncidentReporter,
  NO_ERROR_REPORTER,
  NO_INCIDENTS,
  ownFaultOf,
  REPORT_PLACE,
  SERVICE_DOWN_KIND
} from '@quaerentor/kernel'
import { UnreadableBotError } from '@quaerentor/modules/bots'
import { ZodError } from 'zod'

interface Reply {
  status(code: number): { json(body: ApiError): void }
}

/** What the filter reads of a request for its incident: the pattern of its route, never its address, and the ids it carries. */
interface FailedRequest {
  readonly method?: string
  readonly route?: { readonly path?: unknown }
  readonly params?: Record<string, unknown>
  readonly user?: { readonly id?: unknown }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** What a word of a fingerprint may not hold, put out of a route's pattern. */
const NOT_OF_A_FINGERPRINT = /[^\w.:/{}-]/g

const idOf = (value: unknown): string | undefined =>
  typeof value === 'string' && UUID.test(value) ? value.toLowerCase() : undefined

/** The sign-in that cannot be reached comes as the contract's answer 503; any other failure is named by its error. */
const kindOfRequestFailure = (exception: unknown): string =>
  exception instanceof HttpException && codeOf(exception.getResponse()) === API_ERROR_CODE.IdentityUnavailable
    ? SERVICE_DOWN_KIND.Identity
    : failureKindOf(exception)

/** The answers that tell of an incident: an error of the server, and the sign-in that cannot be reached. */
const INCIDENT_CODES: readonly ApiErrorCode[] = [API_ERROR_CODE.Internal, API_ERROR_CODE.IdentityUnavailable]

/**
 * The incident of a request that failed with an error of the server (task 18.3): the error's class at the method and the pattern of the route,
 * with the signed-in user and the bot of the route, when there are. Never the address, the body or a value of the query.
 */
export function incidentOfRequest(
  exception: unknown,
  request: FailedRequest,
  at: Date
): Parameters<IncidentReporter['report']>[0] {
  const path = typeof request.route?.path === 'string' ? request.route.path : 'unmatched'
  const userId = idOf(request.user?.id)
  const botId = idOf(request.params?.botId)
  return {
    source: INCIDENT_SOURCE.Request,
    kind: kindOfRequestFailure(exception).replace(NOT_OF_A_FINGERPRINT, '_'),
    place: `${request.method ?? 'ANY'}:${path}`.replace(NOT_OF_A_FINGERPRINT, '_'),
    ...(userId !== undefined && { userId }),
    ...(botId !== undefined && { botId }),
    at
  }
}

/** The codes of the statuses that the pages tell apart; any other refusal is `request_refused`. */
const CODE_OF_STATUS: Partial<Record<number, ApiErrorCode>> = {
  [HttpStatus.NOT_FOUND]: API_ERROR_CODE.NotFound,
  [HttpStatus.UNAUTHORIZED]: API_ERROR_CODE.Unauthenticated,
  [HttpStatus.CONFLICT]: API_ERROR_CODE.VersionConflict,
  [HttpStatus.UNPROCESSABLE_ENTITY]: API_ERROR_CODE.SecretRefused
}

/** The code an exception of a handler names itself (`{ code, message }`), when it is one of the contract's. */
function codeOf(response: unknown): ApiErrorCode | undefined {
  const named = typeof response === 'object' && response !== null && 'code' in response ? response.code : undefined
  return Object.values(API_ERROR_CODE).find((code) => code === named)
}

/** Turns every error of the API into the one shape of the contract. */
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name)

  /**
   * `reporter` gets the errors that nothing expected (record 0010); the refusals of the API's own rules are not errors of the code. Without
   * `incidents`, as in a test of the shape of the errors, a failed request tells of no incident.
   */
  constructor(
    private readonly reporter: ErrorReporter = NO_ERROR_REPORTER,
    private readonly incidents: IncidentReporter = NO_INCIDENTS,
    private readonly clock: Pick<Clock, 'now'> = { now: () => new Date() }
  ) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const { status, body, event, own = false } = this.describe(exception)
    if (INCIDENT_CODES.includes(body.code) && !own) this.tellIncident(exception, host, event)
    host.switchToHttp().getResponse<Reply>().status(status).json(body)
  }

  /** The incident of the request, with Sentry's event when there is one; nothing of it can fail the answer, which goes out as it would have. */
  private tellIncident(exception: unknown, host: ArgumentsHost, event: string | null): void {
    try {
      const incident = incidentOfRequest(exception, host.switchToHttp().getRequest<FailedRequest>(), this.clock.now())
      this.incidents.report(event === null ? incident : { ...incident, sentryIssue: event })
    } catch {
      // A request that cannot be read tells of no incident
    }
  }

  /** The answer, and Sentry's event of an error that nothing expected: none for a refusal, or where Sentry is not set. */
  private describe(exception: unknown): { status: number; body: ApiError; event: string | null; own?: boolean } {
    if (exception instanceof ZodError) {
      const issues = exception.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message }))
      return {
        status: HttpStatus.BAD_REQUEST,
        body: { code: API_ERROR_CODE.ValidationFailed, message: 'The request is not valid', issues },
        event: null
      }
    }
    if (exception instanceof UnreadableBotError) {
      // The log names the bot and what cannot be read; the answer names neither (I-179)
      this.logger.warn(exception.message)
      return {
        status: HttpStatus.CONFLICT,
        body: { code: API_ERROR_CODE.BotUnreadable, message: 'The stored settings of this bot cannot be read' },
        event: null
      }
    }
    if (exception instanceof HttpException) {
      const status = exception.getStatus()
      const code = codeOf(exception.getResponse()) ?? CODE_OF_STATUS[status] ?? API_ERROR_CODE.RequestRefused
      const response = exception.getResponse()
      // The one error that names an address: the invitation that is for another account, with the address masked (task 22.3)
      const address =
        code === API_ERROR_CODE.InvitationOtherAccount &&
        typeof response === 'object' &&
        'address' in response &&
        typeof response.address === 'string'
          ? response.address
          : undefined
      // And the one that names the limits of a plan that a bot passes: a bot that does not fit its new owner's plan (task 22.6)
      const limits =
        code === API_ERROR_CODE.HandoverDoesNotFit &&
        typeof response === 'object' &&
        'limits' in response &&
        Array.isArray(response.limits)
          ? response.limits.filter((limit): limit is string => typeof limit === 'string')
          : undefined
      return {
        status,
        body: {
          code,
          message: exception.message,
          ...(address !== undefined && { address }),
          ...(limits !== undefined && { limits })
        },
        event: null
      }
    }
    this.logger.error(exception instanceof Error ? exception.stack : String(exception))
    // What the user's own setup caused is no error of the code, and no incident: Sentry's month is kept for the others (task 18.3)
    const own = ownFaultOf(exception) !== undefined
    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      body: { code: API_ERROR_CODE.Internal, message: 'The request failed' },
      event: own ? null : this.reporter.report(exception, REPORT_PLACE.Request),
      own
    }
  }
}
