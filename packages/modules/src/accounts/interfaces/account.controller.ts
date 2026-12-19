import { NOTIFICATION_KIND } from '@quaerentor/kernel'
import { Body, Controller, Delete, Get, HttpCode, Inject, Patch, Post, Put, Req, UseGuards } from '@nestjs/common'
import {
  type Account,
  type Avatar,
  avatarSchema,
  type Changed,
  type ChangeEmail,
  changeEmailSchema,
  type ChangePassword,
  changePasswordSchema,
  type ConfirmEmailChange,
  confirmEmailChangeSchema,
  type Sent,
  type UpdateAccount,
  updateAccountSchema
} from '@quaerentor/contracts'
import { Tells, type Answer, ZodValidationPipe } from '../../nest/index.js'
import { ACCOUNT_SETTINGS, type AccountSettings } from '../application/account-settings.js'
import type { User } from '../domain/user.js'
import { accountAnswerOf } from './account-answer.js'
import { callerOf } from './caller.js'
import { rethrowAccountError } from './account-error.js'
import type { CookieRequest } from './session-cookie.js'
import { CurrentUser, DeletingAllowed, SignedIn, WaitingAllowed } from './signed-in.guard.js'

/**
 * The signed-in user's own record and its settings (the routes `getAccount` to `deleteAvatar`). A body of the routes of the email, the
 * password and the picture holds a code, a password or a photo, so none is ever logged.
 */
@Controller('account')
@UseGuards(SignedIn)
export class AccountController {
  constructor(@Inject(ACCOUNT_SETTINGS) private readonly settings: AccountSettings) {}

  @Get()
  @WaitingAllowed()
  @DeletingAllowed()
  read(@CurrentUser() user: User): Account {
    return accountAnswerOf(user)
  }

  @Patch()
  update(
    @CurrentUser() user: User,
    @Req() request: CookieRequest,
    @Body(new ZodValidationPipe(updateAccountSchema)) body: UpdateAccount
  ): Answer<Account> {
    return this.settings.update(callerOf(user, request), body).then(accountAnswerOf, rethrowAccountError)
  }

  @Post('email')
  @HttpCode(200)
  changeEmail(
    @CurrentUser() user: User,
    @Req() request: CookieRequest,
    @Body(new ZodValidationPipe(changeEmailSchema)) { email, password }: ChangeEmail
  ): Answer<Sent> {
    return this.settings
      .requestEmailChange(callerOf(user, request), email, password)
      .then(() => ({ sent: true as const }), rethrowAccountError)
  }

  @Post('email/confirm')
  @Tells(NOTIFICATION_KIND.EmailChanged)
  @HttpCode(200)
  confirmEmailChange(
    @CurrentUser() user: User,
    @Req() request: CookieRequest,
    @Body(new ZodValidationPipe(confirmEmailChangeSchema)) { code }: ConfirmEmailChange
  ): Answer<Account> {
    return this.settings.confirmEmailChange(callerOf(user, request), code).then(accountAnswerOf, rethrowAccountError)
  }

  @Post('password')
  @Tells(NOTIFICATION_KIND.PasswordChanged)
  @HttpCode(200)
  changePassword(
    @CurrentUser() user: User,
    @Req() request: CookieRequest,
    @Body(new ZodValidationPipe(changePasswordSchema)) { currentPassword, newPassword }: ChangePassword
  ): Answer<Changed> {
    return this.settings
      .changePassword(callerOf(user, request), currentPassword, newPassword)
      .then(() => ({ changed: true as const }), rethrowAccountError)
  }

  @Put('avatar')
  setAvatar(
    @CurrentUser() user: User,
    @Req() request: CookieRequest,
    @Body(new ZodValidationPipe(avatarSchema)) { image }: Avatar
  ): Answer<Account> {
    return this.settings.setAvatar(callerOf(user, request), image).then(accountAnswerOf, rethrowAccountError)
  }

  @Delete('avatar')
  removeAvatar(@CurrentUser() user: User, @Req() request: CookieRequest): Answer<Account> {
    return this.settings.removeAvatar(callerOf(user, request)).then(accountAnswerOf, rethrowAccountError)
  }
}
