import { Body, Controller, Get, Inject, NotFoundException, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common'
import {
  type CreateReport,
  type CreateReportMessage,
  createReportMessageSchema,
  createReportSchema,
  type Report,
  type ReportAllowance,
  type ReportList
} from '@quaerentor/contracts'
import { CurrentUser, rethrowAccountError, SignedIn, type User } from '../../accounts/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { REPORTS, type Reports } from '../application/reports.js'
import { reportRefusal } from './report-error.js'

/**
 * The user's own reports (the routes `createReport`, `listReports`, `getReport`, `createReportMessage` and `getReportAllowance`). Every route names the signed-in
 * user and no other: there is no id of a user in the path, and a report that is another's is answered as one that does not exist.
 */
@Controller('support/reports')
@UseGuards(SignedIn)
export class ReportsController {
  constructor(@Inject(REPORTS) private readonly reports: Reports) {}

  /** Declared before `:reportId`, which would take its name for an id. */
  @Get('allowance')
  allowance(@CurrentUser() user: User): Answer<ReportAllowance> {
    return this.reports.allowance(user.id)
  }

  @Post()
  create(
    @CurrentUser() user: User,
    @Body(new ZodValidationPipe(createReportSchema)) body: CreateReport
  ): Answer<Report> {
    return this.reports.create(user.id, body).then((result) => {
      if (!result.ok) throw reportRefusal(result.error)
      return result.value
    }, rethrowAccountError)
  }

  @Get()
  list(@CurrentUser() user: User): Answer<ReportList> {
    return this.reports.list(user.id)
  }

  @Get(':reportId')
  read(@CurrentUser() user: User, @Param('reportId', ParseUUIDPipe) reportId: string): Answer<Report> {
    return this.reports.report(user.id, reportId).then((report) => {
      if (report === null) throw new NotFoundException('No such report')
      return report
    })
  }

  @Post(':reportId/messages')
  reply(
    @CurrentUser() user: User,
    @Param('reportId', ParseUUIDPipe) reportId: string,
    @Body(new ZodValidationPipe(createReportMessageSchema)) body: CreateReportMessage
  ): Answer<Report> {
    return this.reports.reply(user.id, reportId, body).then((result) => {
      if (!result.ok) throw reportRefusal(result.error)
      return result.value
    }, rethrowAccountError)
  }
}
