import { Body, Controller, Get, HttpCode, HttpStatus, HttpException, Inject, Post, UseGuards } from '@nestjs/common'
import {
  acceptLegalSchema,
  API_ERROR_CODE,
  type LegalAcceptance,
  type LegalNotice
} from '@quaerentor/contracts'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { LEGAL_PAGES, LegalNotPublished, type LegalPages } from '../application/legal-pages.js'
import type { User } from '../domain/user.js'
import { CurrentUser, SignedIn } from './signed-in.guard.js'

/** Who answers for the service and the versions of the legal pages (the route `getLegalNotice`), open to everyone. */
@Controller('legal')
export class LegalNoticeController {
  constructor(@Inject(LEGAL_PAGES) private readonly legal: LegalPages) {}

  @Get()
  read(): LegalNotice {
    return this.legal.notice()
  }
}

/** What the signed-in user accepted of the legal pages (the routes `getLegalAcceptance` and `acceptLegal`). */
@Controller('account/legal')
@UseGuards(SignedIn)
export class LegalAcceptanceController {
  constructor(@Inject(LEGAL_PAGES) private readonly legal: LegalPages) {}

  @Get()
  read(@CurrentUser() user: User): Answer<LegalAcceptance> {
    return this.legal.acceptanceOf(user)
  }

  @Post()
  @HttpCode(200)
  accept(
    @CurrentUser() user: User,
    @Body(new ZodValidationPipe(acceptLegalSchema)) _body: unknown
  ): Answer<LegalAcceptance> {
    return this.legal.accept(user).catch((error: unknown) => {
      if (error instanceof LegalNotPublished) {
        throw new HttpException(
          { code: API_ERROR_CODE.LegalNotPublished, message: error.message },
          HttpStatus.FORBIDDEN
        )
      }
      throw error
    })
  }
}
