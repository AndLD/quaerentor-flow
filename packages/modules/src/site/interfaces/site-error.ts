import { HttpException, HttpStatus, NotFoundException, UnprocessableEntityException } from '@nestjs/common'
import { API_ERROR_CODE } from '@quaerentor/contracts'
import { rethrowAccountError } from '../../accounts/index.js'
import {
  TooManyVideos,
  UploadCut,
  UploadLengthRequired,
  UploadRefused,
  UploadTooLarge,
  VideoFileInUse,
  VideoFileMissing,
  VideoNotFound,
  VideosChangedMeanwhile
} from '../application/intro-videos.js'
import { PhotoRefused, SiteContentHidden, TextOutsideGroup } from '../application/site-content.js'

const refusal = (code: string, message: string, status: HttpStatus): HttpException =>
  new HttpException({ code, message }, status)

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
  if (error instanceof UploadRefused)
    throw refusal(API_ERROR_CODE.FileRefused, error.message, HttpStatus.UNPROCESSABLE_ENTITY)
  if (error instanceof UploadTooLarge)
    throw refusal(API_ERROR_CODE.FileTooLarge, error.message, HttpStatus.PAYLOAD_TOO_LARGE)
  if (error instanceof UploadLengthRequired)
    throw refusal(API_ERROR_CODE.LengthRequired, error.message, HttpStatus.LENGTH_REQUIRED)
  if (error instanceof UploadCut) throw refusal(API_ERROR_CODE.UploadCut, error.message, HttpStatus.BAD_REQUEST)
  if (error instanceof VideoNotFound) throw refusal(API_ERROR_CODE.VideoNotFound, error.message, HttpStatus.NOT_FOUND)
  if (error instanceof VideoFileMissing)
    throw refusal(API_ERROR_CODE.VideoFileMissing, error.message, HttpStatus.UNPROCESSABLE_ENTITY)
  if (error instanceof TooManyVideos)
    throw refusal(API_ERROR_CODE.TooManyVideos, error.message, HttpStatus.UNPROCESSABLE_ENTITY)
  if (error instanceof VideoFileInUse) throw refusal(API_ERROR_CODE.VideoInUse, error.message, HttpStatus.CONFLICT)
  if (error instanceof VideosChangedMeanwhile)
    throw refusal(API_ERROR_CODE.VersionConflict, error.message, HttpStatus.CONFLICT)
  return rethrowAccountError(error)
}
