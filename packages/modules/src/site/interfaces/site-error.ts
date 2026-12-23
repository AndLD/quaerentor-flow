import { HttpException, HttpStatus, NotFoundException, UnprocessableEntityException } from '@nestjs/common'
import { API_ERROR_CODE } from '@quaerentor/contracts'
import { rethrowAccountError } from '../../accounts/index.js'
import { PhotoRefused, SiteContentHidden, TextOutsideGroup } from '../application/site-content.js'

/** Throws a failure of the words of the website as the HTTP error of the contract; the file storage's is the accounts' answer. */
export function rethrowSiteError(error: unknown): never {
  if (error instanceof SiteContentHidden) throw new NotFoundException('No such content')
  if (error instanceof TextOutsideGroup) throw new UnprocessableEntityException(error.message)
  if (error instanceof PhotoRefused) {
    throw new HttpException(
      { code: API_ERROR_CODE.ImageRefused, message: error.message },
      HttpStatus.UNPROCESSABLE_ENTITY
    )
  }
  return rethrowAccountError(error)
}
