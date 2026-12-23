import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  HttpException,
  Inject,
  NotFoundException,
  Param,
  Post,
  UseGuards
} from '@nestjs/common'
import {
  API_ERROR_CODE,
  LEGAL_DOCUMENTS,
  type LegalAcceptance,
  type LegalNotice,
  type LegalPageVersion
} from '@quaerentor/contracts'
import type { Answer } from '../../nest/index.js'
import { LEGAL_PAGES, LegalNotPublished, type LegalPages } from '../application/legal-pages.js'
import type { User } from '../domain/user.js'
import { CurrentUser, SignedIn } from './signed-in.guard.js'

/** Who answers for the service and the versions of the legal pages (the route `getLegalNotice`), open to everyone. */
@Controller('legal')
export class LegalNoticeController {
  constructor(@Inject(LEGAL_PAGES) private readonly legal: LegalPages) {}

  @Get()
  read(): Answer<LegalNotice> {
    return this.legal.notice()
  }

  /** The version in force of a page, with its text when an admin published it (the route `getLegalPage`). */
  @Get(':document')
  page(@Param('document') document: string): Answer<LegalPageVersion> {
    const known = LEGAL_DOCUMENTS.find((page) => page === document)
    if (known === undefined) throw new NotFoundException('No such legal page')
    return this.legal.page(known)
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
  accept(@CurrentUser() user: User): Answer<LegalAcceptance> {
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
