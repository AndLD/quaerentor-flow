import { NOTIFICATION_KIND } from '@quaerentor/kernel'
import {
  BadGatewayException,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Post,
  Req,
  Res,
  StreamableFile,
  UseGuards,
  Body
} from '@nestjs/common'
import {
  type Account,
  type AccountDeletion,
  API_ERROR_CODE,
  type RequestDeletion,
  requestDeletionSchema
} from '@quaerentor/contracts'
import {
  clearSessionCookie,
  CurrentUser,
  DeletingAllowed,
  rethrowAccountError,
  sessionSecretOf,
  SignedIn,
  WaitingAllowed,
  type CookieRequest,
  type CookieResponse,
  type User,
  accountAnswerOf
} from '../../accounts/index.js'
import { Tells, type Answer, ZodValidationPipe } from '../../nest/index.js'
import { GatewayRefused } from '../../billing/index.js'
import { ACCOUNT_DELETIONS, type AccountDeletions } from '../application/account-deletions.js'
import { DATA_EXPORTS, type DataExports } from '../application/data-exports.js'

/** A failure of the deletion as the HTTP error of the contract: the gateway's refusal to cancel a subscription (17.3), else the account's. */
function rethrowDeletionError(error: unknown): never {
  if (error instanceof GatewayRefused) {
    throw new BadGatewayException({
      code: API_ERROR_CODE.GatewayRefused,
      message: 'The subscription could not be cancelled at the payment gateway; nothing was changed, try again'
    })
  }
  return rethrowAccountError(error)
}

/** What the export's answer sets itself: a file to save, which nothing keeps. */
interface ExportResponse {
  setHeader(name: string, value: string): void
}

const JSON_FILE = 'application/json'

/**
 * The export of the signed-in user's data and the deletion of their account (task 12.18): the routes `exportAccountData`,
 * `requestAccountDeletion` and `cancelAccountDeletion`. The body of the request holds a password, so it is never logged.
 */
@Controller('account')
@UseGuards(SignedIn)
export class AccountDataController {
  constructor(
    @Inject(DATA_EXPORTS) private readonly exports: DataExports,
    @Inject(ACCOUNT_DELETIONS) private readonly deletions: AccountDeletions
  ) {}

  @Get('export')
  @Tells(NOTIFICATION_KIND.DataExportReady)
  @WaitingAllowed()
  @DeletingAllowed()
  export(@CurrentUser() user: User, @Res({ passthrough: true }) response: ExportResponse): Answer<StreamableFile> {
    return this.exports.make(user.id).then(({ name, text }) => {
      response.setHeader('content-disposition', `attachment; filename="${name}"`)
      // The file holds a person's data: no cache and no other place keeps it
      response.setHeader('cache-control', 'no-store')
      const bytes = Buffer.from(text)
      return new StreamableFile(bytes, { type: JSON_FILE, length: bytes.length })
    })
  }

  /** Allowed to an account that is being deleted too: asking again gives the same answer, and finishes what a failure left half done. */
  @Post('deletion')
  @Tells(NOTIFICATION_KIND.DeletionScheduled)
  @HttpCode(200)
  @DeletingAllowed()
  request(
    @CurrentUser() user: User,
    @Req() request: CookieRequest,
    @Body(new ZodValidationPipe(requestDeletionSchema)) { password }: RequestDeletion,
    @Res({ passthrough: true }) response: CookieResponse
  ): Answer<AccountDeletion> {
    return this.deletions.request({ user, secret: sessionSecretOf(request) }, password).then((eraseAt) => {
      clearSessionCookie(response)
      return { eraseAt: eraseAt.toISOString() }
    }, rethrowDeletionError)
  }

  @Delete('deletion')
  @DeletingAllowed()
  cancel(@CurrentUser() user: User): Answer<Account> {
    return this.deletions.cancel(user.id).then((cancelled) => {
      if (!cancelled && user.eraseAt !== null) {
        throw new ConflictException({ code: API_ERROR_CODE.AccountDeleting, message: 'The erasure has begun' })
      }
      return accountAnswerOf({ ...user, eraseAt: null })
    })
  }
}
