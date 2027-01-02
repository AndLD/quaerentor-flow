import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common'
import { API_ERROR_CODE, type ApiError, type ApiErrorCode } from '@quaerentor/contracts'
import {
  type Clock,
  failureKindOf,
  INCIDENT_SOURCE,
  type IncidentReporter,
  NO_INCIDENTS,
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

  /** Without a reporter, as in a test of the shape of the errors, a failed request tells of no incident. */
  constructor(
    private readonly incidents: IncidentReporter = NO_INCIDENTS,
    private readonly clock: Pick<Clock, 'now'> = { now: () => new Date() }
  ) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const { status, body } = this.describe(exception)
    if (INCIDENT_CODES.includes(body.code)) {
      // The reporter waits for nothing and never throws: the answer goes out as it would have
      this.incidents.report(
        incidentOfRequest(exception, host.switchToHttp().getRequest<FailedRequest>(), this.clock.now())
      )
    }
    host.switchToHttp().getResponse<Reply>().status(status).json(body)
  }

  private describe(exception: unknown): { status: number; body: ApiError } {
    if (exception instanceof ZodError) {
      const issues = exception.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message }))
      return {
        status: HttpStatus.BAD_REQUEST,
        body: { code: API_ERROR_CODE.ValidationFailed, message: 'The request is not valid', issues }
      }
    }
    if (exception instanceof UnreadableBotError) {
      // The log names the bot and what cannot be read; the answer names neither (I-179)
      this.logger.warn(exception.message)
      return {
        status: HttpStatus.CONFLICT,
        body: { code: API_ERROR_CODE.BotUnreadable, message: 'The stored settings of this bot cannot be read' }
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
        }
      }
    }
    this.logger.error(exception instanceof Error ? exception.stack : String(exception))
    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      body: { code: API_ERROR_CODE.Internal, message: 'The request failed' }
    }
  }
}
