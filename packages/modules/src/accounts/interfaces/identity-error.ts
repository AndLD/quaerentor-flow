import { HttpException, HttpStatus, Logger } from '@nestjs/common'
import { API_ERROR_CODE, type ApiErrorCode } from '@quaerentor/contracts'
import {
  IDENTITY_REFUSAL,
  type IdentityRefusal,
  IdentityRefused,
  IdentityUnavailable
} from '../application/identity-provider.js'

const logger = new Logger('IdentityProvider')

const ANSWER_OF: Readonly<Record<IdentityRefusal, { status: HttpStatus; code: ApiErrorCode; message: string }>> = {
  [IDENTITY_REFUSAL.Credentials]: {
    status: HttpStatus.UNAUTHORIZED,
    code: API_ERROR_CODE.SignInRefused,
    message: 'The email or the password is wrong'
  },
  [IDENTITY_REFUSAL.EmailNotConfirmed]: {
    status: HttpStatus.FORBIDDEN,
    code: API_ERROR_CODE.EmailNotConfirmed,
    message: 'The email is not confirmed yet'
  },
  [IDENTITY_REFUSAL.TooManyAttempts]: {
    status: HttpStatus.TOO_MANY_REQUESTS,
    code: API_ERROR_CODE.TooManyAttempts,
    message: 'Too many attempts: try again later'
  },
  [IDENTITY_REFUSAL.EmailTaken]: {
    status: HttpStatus.CONFLICT,
    code: API_ERROR_CODE.EmailTaken,
    message: 'An account with this email exists already'
  },
  [IDENTITY_REFUSAL.PasswordRefused]: {
    status: HttpStatus.UNPROCESSABLE_ENTITY,
    code: API_ERROR_CODE.PasswordRefused,
    message: 'The password does not meet the rules'
  },
  [IDENTITY_REFUSAL.CodeRefused]: {
    status: HttpStatus.UNPROCESSABLE_ENTITY,
    code: API_ERROR_CODE.CodeRefused,
    message: 'The code is wrong or has expired'
  },
  [IDENTITY_REFUSAL.AccountBlocked]: {
    status: HttpStatus.FORBIDDEN,
    code: API_ERROR_CODE.AccountBlocked,
    message: 'An admin blocked the account'
  },
  [IDENTITY_REFUSAL.SignUpClosed]: {
    status: HttpStatus.FORBIDDEN,
    code: API_ERROR_CODE.SignUpClosed,
    message: 'The sign-up is closed: no new account is made now'
  },
  [IDENTITY_REFUSAL.CurrentPasswordRefused]: {
    status: HttpStatus.UNPROCESSABLE_ENTITY,
    code: API_ERROR_CODE.CurrentPasswordRefused,
    message: 'The current password is wrong'
  },
  [IDENTITY_REFUSAL.SignInExpired]: {
    status: HttpStatus.UNAUTHORIZED,
    code: API_ERROR_CODE.SignInExpired,
    message: 'The sign-in waited too long for its code: begin again'
  },
  [IDENTITY_REFUSAL.PasswordExists]: {
    status: HttpStatus.CONFLICT,
    code: API_ERROR_CODE.PasswordExists,
    message: 'The account has a password already'
  },
  [IDENTITY_REFUSAL.LastSignInMethod]: {
    status: HttpStatus.CONFLICT,
    code: API_ERROR_CODE.LastSignInMethod,
    message: 'The only way the account is signed in stays on'
  },
  [IDENTITY_REFUSAL.GoogleConfirmationNeeded]: {
    status: HttpStatus.FORBIDDEN,
    code: API_ERROR_CODE.GoogleConfirmationNeeded,
    message: 'A new sign-in with Google is needed first'
  },
  // The sign-in with Google ends on a page, which tells it by a notice of its own
  [IDENTITY_REFUSAL.GoogleUnlinked]: {
    status: HttpStatus.UNAUTHORIZED,
    code: API_ERROR_CODE.SignInRefused,
    message: 'The account does not sign in with Google'
  }
}

/** Throws an error of the identity provider as the HTTP error of the contract, and any other as it is. An answer that never came is logged. */
export function rethrowAsHttp(error: unknown): never {
  if (error instanceof IdentityRefused) {
    const { status, code, message } = ANSWER_OF[error.reason]
    throw new HttpException({ code, message }, status)
  }
  if (error instanceof IdentityUnavailable) {
    logger.error(`${error.message}: ${String(error.cause)}`)
    throw new HttpException(
      { code: API_ERROR_CODE.IdentityUnavailable, message: 'No one can sign in now: try again later' },
      HttpStatus.SERVICE_UNAVAILABLE
    )
  }
  throw error
}
