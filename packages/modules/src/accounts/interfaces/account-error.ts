import { HttpException, HttpStatus, Logger, UnauthorizedException } from '@nestjs/common'
import { API_ERROR_CODE } from '@quaerentor/contracts'
import { SessionEnded } from '../application/access-tokens.js'
import { FileStorageUnavailable } from '../application/file-storage.js'
import { ImageRefused } from '../application/avatar.js'
import { rethrowAsHttp } from './identity-error.js'

const logger = new Logger('FileStorage')

/**
 * Throws a failure of the settings as the HTTP error of the contract: the identity provider's as `rethrowAsHttp` does, and the picture's, the
 * file storage's and the ended session's. An answer that never came is logged.
 */
export function rethrowAccountError(error: unknown): never {
  if (error instanceof ImageRefused) {
    throw new HttpException(
      { code: API_ERROR_CODE.ImageRefused, message: error.message },
      HttpStatus.UNPROCESSABLE_ENTITY
    )
  }
  if (error instanceof FileStorageUnavailable) {
    logger.error(error.message)
    throw new HttpException(
      { code: API_ERROR_CODE.FilesUnavailable, message: 'Pictures cannot be kept or shown now: try again later' },
      HttpStatus.SERVICE_UNAVAILABLE
    )
  }
  if (error instanceof SessionEnded) throw new UnauthorizedException('Not signed in')
  return rethrowAsHttp(error)
}
