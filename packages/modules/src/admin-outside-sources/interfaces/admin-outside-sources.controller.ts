import { Body, Controller, Delete, Get, Header, Inject, NotFoundException, Param, Put } from '@nestjs/common'
import {
  AUDIT_ACTION,
  AUDIT_TARGET,
  type OutsideLimit,
  outsideLimitSchema,
  outsideSourceIdSchema,
  type OutsideSource,
  type OutsideSources,
  PERMISSION
} from '@quaerentor/contracts'
import { Audited, type AuditedCall, type AuditedTarget, Requires } from '../../access/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { OUTSIDE_SOURCES_ADMIN, type OutsideSourcesAdmin } from '../application/outside-sources-admin.js'

/** The id of a source of the path, or 404 for what cannot be one: a name or a bare host, never an address. */
function sourceOf(id: string): string {
  const parsed = outsideSourceIdSchema.safeParse(id)
  if (!parsed.success) throw new NotFoundException('No such source')
  return parsed.data
}

/** What an entry of the log says of a source: its name or its host and nothing of an address, and for a limit the numbers set. */
const sourceTarget = (call: AuditedCall, change?: Readonly<Record<string, unknown>>): AuditedTarget => ({
  type: AUDIT_TARGET.OutsideSource,
  id: call.params['source'] ?? null,
  ...(change !== undefined && { change })
})

/**
 * The outside sources in the admin area (task 28.5): one permission reads and changes all of it. A change of a limit holds from the next request of
 * every process, within the few seconds that they take to read the table again, and is in the audit log with the numbers that were set.
 */
@Controller('admin/outside-sources')
@Requires(PERMISSION.OutsideManage)
export class AdminOutsideSourcesController {
  constructor(@Inject(OUTSIDE_SOURCES_ADMIN) private readonly sources: OutsideSourcesAdmin) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(): Answer<OutsideSources> {
    return this.sources.list()
  }

  @Put(':source/limit')
  @Header('Cache-Control', 'no-store')
  @Audited(AUDIT_ACTION.OutsideLimitSet, (call) => sourceTarget(call, { ...(call.body as OutsideLimit) }))
  set(
    @Param('source') source: string,
    @Body(new ZodValidationPipe(outsideLimitSchema)) limit: OutsideLimit
  ): Answer<OutsideSource> {
    return this.sources.set(sourceOf(source), limit)
  }

  @Delete(':source/limit')
  @Header('Cache-Control', 'no-store')
  @Audited(AUDIT_ACTION.OutsideLimitReset, (call) => sourceTarget(call))
  reset(@Param('source') source: string): Answer<OutsideSource> {
    return this.sources.reset(sourceOf(source)).then((row) => {
      if (row === null) throw new NotFoundException('That source has no setting of an admin')
      return row
    })
  }

  @Delete(':source/pause')
  @Header('Cache-Control', 'no-store')
  @Audited(AUDIT_ACTION.OutsidePauseEnd, (call) => sourceTarget(call))
  endPause(@Param('source') source: string): Answer<OutsideSource> {
    return this.sources.endPause(sourceOf(source)).then((row) => {
      if (row === null) throw new NotFoundException('That source is not paused')
      return row
    })
  }
}
