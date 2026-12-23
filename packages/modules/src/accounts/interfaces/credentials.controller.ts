import { Body, Controller, Get, HttpCode, Inject, Optional, Post, Req } from '@nestjs/common'
import {
  type Changed,
  type ConfirmSignUp,
  confirmSignUpSchema,
  type Confirmed,
  type ForgotPassword,
  forgotPasswordSchema,
  type ResendConfirmation,
  resendConfirmationSchema,
  type ResetPassword,
  resetPasswordSchema,
  type Sent,
  type SignUp,
  signUpSchema,
  type SignUpStatus
} from '@quaerentor/contracts'
import { addressOf, PROXIES_IN_FRONT, PROXY_TRUST, type AddressedRequest, type ProxyTrust } from '../../http/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { ACCOUNT_CREDENTIALS, type AccountCredentials } from '../application/account-credentials.js'
import { rethrowAsHttp } from './identity-error.js'

const SENT = { sent: true } as const

/**
 * Making an account and mending its password (the routes `signUp`, `confirmSignUp`, `resendConfirmation`, `forgotPassword` and
 * `resetPassword`). A body of these routes holds a password or a code, so none is ever logged.
 */
@Controller()
export class CredentialsController {
  constructor(
    @Inject(ACCOUNT_CREDENTIALS) private readonly credentials: AccountCredentials,
    @Optional() @Inject(PROXY_TRUST) private readonly proxies: ProxyTrust = PROXIES_IN_FRONT
  ) {}

  @Get('sign-up/status')
  signUpStatus(): Answer<SignUpStatus> {
    return this.credentials.signUpStatus()
  }

  // Only the acceptance of the terms is asked here; storing its version and linking the texts is task 14.5
  @Post('sign-up')
  @HttpCode(200)
  signUp(
    @Body(new ZodValidationPipe(signUpSchema)) { email, password, language }: SignUp,
    @Req() request: AddressedRequest
  ): Answer<Sent> {
    return this.credentials
      .signUp({ email, password, language }, addressOf(request, this.proxies))
      .then(() => SENT, rethrowAsHttp)
  }

  @Post('sign-up/confirm')
  @HttpCode(200)
  confirmSignUp(@Body(new ZodValidationPipe(confirmSignUpSchema)) { email, code }: ConfirmSignUp): Answer<Confirmed> {
    return this.credentials.confirmSignUp(email, code).then(() => ({ confirmed: true as const }), rethrowAsHttp)
  }

  @Post('sign-up/resend')
  @HttpCode(200)
  resendConfirmation(
    @Body(new ZodValidationPipe(resendConfirmationSchema)) { email }: ResendConfirmation
  ): Answer<Sent> {
    return this.credentials.resendConfirmation(email).then(() => SENT, rethrowAsHttp)
  }

  @Post('password/forgot')
  @HttpCode(200)
  forgotPassword(@Body(new ZodValidationPipe(forgotPasswordSchema)) { email }: ForgotPassword): Answer<Sent> {
    return this.credentials.forgotPassword(email).then(() => SENT, rethrowAsHttp)
  }

  @Post('password/reset')
  @HttpCode(200)
  resetPassword(
    @Body(new ZodValidationPipe(resetPasswordSchema)) { email, code, password }: ResetPassword
  ): Answer<Changed> {
    return this.credentials.resetPassword(email, code, password).then(() => ({ changed: true as const }), rethrowAsHttp)
  }
}
