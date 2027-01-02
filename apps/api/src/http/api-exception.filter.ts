import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common'
import { API_ERROR_CODE, type ApiError, type ApiErrorCode } from '@quaerentor/contracts'
import { NO_ERROR_REPORTER, REPORT_PLACE, type ErrorReporter } from '@quaerentor/kernel'
import { UnreadableBotError } from '@quaerentor/modules/bots'
import { ZodError } from 'zod'

interface Reply {
  status(code: number): { json(body: ApiError): void }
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

  /** `reporter` gets the errors that nothing expected (record 0010); the refusals of the API's own rules are not errors of the code. */
  constructor(private readonly reporter: ErrorReporter = NO_ERROR_REPORTER) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const { status, body } = this.describe(exception)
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
    this.reporter.report(exception, REPORT_PLACE.Request)
    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      body: { code: API_ERROR_CODE.Internal, message: 'The request failed' }
    }
  }
}
