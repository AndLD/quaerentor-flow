import { Controller, Get, Inject, NotFoundException, Param, UseGuards } from '@nestjs/common'
import type { RunDetail } from '@quaerentor/contracts'
import { CurrentUser, SignedIn, type User } from '../../accounts/index.js'
import type { Answer } from '../../nest/index.js'
import { runAnswerOf } from '../../runs/index.js'
import { RUN_REPORTS, type RunReports } from '../application/run-reports.js'

/** A run with its breakdown and its posts (the route `getRun` of the contracts). */
@Controller('bots/:botId/runs/:runId')
@UseGuards(SignedIn)
export class RunReportsController {
  constructor(@Inject(RUN_REPORTS) private readonly reports: RunReports) {}

  @Get()
  get(@CurrentUser() user: User, @Param('botId') botId: string, @Param('runId') runId: string): Answer<RunDetail> {
    return this.reports.of(user, botId, runId).then((report) => {
      if (report === null) throw new NotFoundException('No such run')
      const { run, topics, kept, posts, problems } = report
      return { run: runAnswerOf(run), topics, kept, posts, problems }
    })
  }
}
