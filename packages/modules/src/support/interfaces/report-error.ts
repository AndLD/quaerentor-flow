import {
  ConflictException,
  HttpException,
  HttpStatus,
  NotFoundException,
  UnprocessableEntityException
} from '@nestjs/common'
import { API_ERROR_CODE } from '@quaerentor/contracts'
import { REPORT_FAILURE, type ReportFailure } from '../application/reports.js'

/**
 * The HTTP error of a report or a message that was not taken, with the code the form tells the person by. It says nothing of the text: the text is not
 * repeated, and the failure is not logged with it.
 */
export function reportRefusal(failure: ReportFailure): HttpException {
  switch (failure) {
    case REPORT_FAILURE.Secret:
      return new UnprocessableEntityException({
        code: API_ERROR_CODE.ReportSecret,
        message: 'The text looks like a key or a token: take it out, and send it again'
      })
    case REPORT_FAILURE.ReportsUsed:
      return new HttpException(
        { code: API_ERROR_CODE.ReportsUsed, message: "The day's reports are used up" },
        HttpStatus.TOO_MANY_REQUESTS
      )
    case REPORT_FAILURE.MessagesUsed:
      return new HttpException(
        { code: API_ERROR_CODE.ReportMessagesUsed, message: "The day's messages are used up" },
        HttpStatus.TOO_MANY_REQUESTS
      )
    case REPORT_FAILURE.Closed:
      return new ConflictException({
        code: API_ERROR_CODE.ReportClosed,
        message: 'The report was closed too long ago to be opened again: send a new one'
      })
    default:
      return new NotFoundException('No such report')
  }
}
