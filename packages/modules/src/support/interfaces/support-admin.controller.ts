import {
  Body,
  Controller,
  Get,
  Header,
  Inject,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Put
} from '@nestjs/common'
import {
  answerReportSchema,
  AUDIT_ACTION,
  AUDIT_TARGET,
  INCIDENT_REACH_LIMIT,
  incidentCleanupSchema,
  PERMISSION,
  setIncidentSeveritySchema,
  setReportStatusSchema,
  supportIncidentFilterSchema,
  supportReportFilterSchema,
  SUPPORT_BOARD_LIMIT,
  type AnswerReport,
  type IncidentCleanup,
  type SetIncidentSeverity,
  type SetReportStatus,
  type SupportIncident,
  type SupportIncidentFilter,
  type SupportIncidentList,
  type SupportReport,
  type SupportReportFilter,
  type SupportReportList
} from '@quaerentor/contracts'
import { Audited, Requires } from '../../access/index.js'
import { CurrentUser, type User } from '../../accounts/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { INCIDENTS, type Incidents } from '../application/incidents.js'
import { SUPPORT_ADMIN_REPORTS, type SupportAdminReports } from '../application/support-admin-reports.js'
import { supportIncidentOf } from '../application/support-admin-incidents.js'
import { reportRefusal } from './report-error.js'

const READS = [PERMISSION.SupportView, PERMISSION.SupportManage] as const

/**
 * The admins' board of support (task 18.4): `support.view` (or `support.manage`) reads, `support.manage` changes, and an admin with neither is told there is
 * nothing at these addresses. Each change is a line of the audit log, which names the report or the incident and never a word of an answer.
 */
@Controller('admin/support')
export class SupportAdminController {
  constructor(
    @Inject(SUPPORT_ADMIN_REPORTS) private readonly reports: SupportAdminReports,
    @Inject(INCIDENTS) private readonly incidents: Incidents
  ) {}

  @Post('reports/search')
  @Requires(...READS)
  @Header('Cache-Control', 'no-store')
  searchReports(
    @Body(new ZodValidationPipe(supportReportFilterSchema)) filter: SupportReportFilter
  ): Answer<SupportReportList> {
    return this.reports.list(filter)
  }

  @Get('reports/:reportId')
  @Requires(...READS)
  @Header('Cache-Control', 'no-store')
  report(@Param('reportId', ParseUUIDPipe) reportId: string): Answer<SupportReport> {
    return this.reports.report(reportId).then((found) => {
      if (found === null) throw new NotFoundException('No such report')
      return found
    })
  }

  @Post('reports/:reportId/messages')
  @Requires(PERMISSION.SupportManage)
  @Header('Cache-Control', 'no-store')
  @Audited(AUDIT_ACTION.SupportAnswer, ({ params, body }) => {
    const { status } = body as AnswerReport
    // Only the status set with the answer, never a word of it
    return {
      type: AUDIT_TARGET.SupportReport,
      id: params['reportId'] ?? null,
      ...(status !== undefined && { change: { status } })
    }
  })
  answer(
    @CurrentUser() admin: User,
    @Param('reportId', ParseUUIDPipe) reportId: string,
    @Body(new ZodValidationPipe(answerReportSchema)) body: AnswerReport
  ): Answer<SupportReport> {
    return this.reports.answer(admin.id, reportId, body).then((result) => {
      if (!result.ok) throw reportRefusal(result.error)
      return result.value
    })
  }

  @Put('reports/:reportId/status')
  @Requires(PERMISSION.SupportManage)
  @Header('Cache-Control', 'no-store')
  @Audited(AUDIT_ACTION.SupportReportStatus, ({ params, body }) => ({
    type: AUDIT_TARGET.SupportReport,
    id: params['reportId'] ?? null,
    change: body as SetReportStatus
  }))
  setStatus(
    @Param('reportId', ParseUUIDPipe) reportId: string,
    @Body(new ZodValidationPipe(setReportStatusSchema)) { status }: SetReportStatus
  ): Answer<SupportReport> {
    return this.reports.setStatus(reportId, status).then((result) => {
      if (!result.ok) throw reportRefusal(result.error)
      return result.value
    })
  }

  @Post('incidents/search')
  @Requires(...READS)
  @Header('Cache-Control', 'no-store')
  searchIncidents(
    @Body(new ZodValidationPipe(supportIncidentFilterSchema)) filter: SupportIncidentFilter
  ): Answer<SupportIncidentList> {
    return this.incidents
      .list({ ...filter, limit: SUPPORT_BOARD_LIMIT })
      .then((found) => ({ incidents: found.map((incident) => supportIncidentOf(incident, [])) }))
  }

  @Get('incidents/:incidentId')
  @Requires(...READS)
  @Header('Cache-Control', 'no-store')
  incident(@Param('incidentId', ParseUUIDPipe) incidentId: string): Answer<SupportIncident> {
    return this.incidentRead(incidentId)
  }

  @Put('incidents/:incidentId/severity')
  @Requires(PERMISSION.SupportManage)
  @Header('Cache-Control', 'no-store')
  @Audited(AUDIT_ACTION.SupportIncidentSeverity, ({ params, body }) => ({
    type: AUDIT_TARGET.Incident,
    id: params['incidentId'] ?? null,
    change: body as SetIncidentSeverity
  }))
  setSeverity(
    @Param('incidentId', ParseUUIDPipe) incidentId: string,
    @Body(new ZodValidationPipe(setIncidentSeveritySchema)) { severity }: SetIncidentSeverity
  ): Answer<SupportIncident> {
    return this.incidents.setSeverity(incidentId, severity).then((changed) => {
      if (changed === null) throw new NotFoundException('No such incident')
      return this.incidentRead(incidentId)
    })
  }

  @Get('cleanup')
  @Requires(...READS)
  @Header('Cache-Control', 'no-store')
  cleanup(): Answer<IncidentCleanup> {
    return this.incidents.cleanup()
  }

  @Put('cleanup')
  @Requires(PERMISSION.SupportManage)
  @Header('Cache-Control', 'no-store')
  @Audited(AUDIT_ACTION.SupportCleanup, ({ body }) => ({
    type: AUDIT_TARGET.IncidentCleanup,
    id: null,
    change: body as IncidentCleanup
  }))
  setCleanup(
    @CurrentUser() admin: User,
    @Body(new ZodValidationPipe(incidentCleanupSchema)) body: IncidentCleanup
  ): Answer<IncidentCleanup> {
    return this.incidents.setCleanup(body, admin.id)
  }

  private incidentRead(incidentId: string): Promise<SupportIncident> {
    return this.incidents.find(incidentId).then((found) => {
      if (found === null) throw new NotFoundException('No such incident')
      return this.incidents.reach(incidentId, INCIDENT_REACH_LIMIT).then((reach) => supportIncidentOf(found, reach))
    })
  }
}
