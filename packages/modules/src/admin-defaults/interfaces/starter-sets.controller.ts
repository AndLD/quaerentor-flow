import {
  Body,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  Post,
  Put,
  UnprocessableEntityException
} from '@nestjs/common'
import {
  API_ERROR_CODE,
  AUDIT_ACTION,
  AUDIT_TARGET,
  type DefaultsChanged,
  offeredLanguageSchema,
  PERMISSION,
  STARTER_REFUSAL,
  type StarterCandidates,
  type StarterLanguages,
  starterLanguagesSchema,
  type StarterOrder,
  starterOrderSchema,
  type StarterSearch,
  starterSearchSchema,
  type StarterSets
} from '@quaerentor/contracts'
import type { Result } from '@quaerentor/kernel'
import { z } from 'zod'
import { Audited, type AuditedCall, type AuditedTarget, Requires } from '../../access/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { STARTER_NOT_FOUND } from '../../service-defaults/index.js'
import {
  STARTER_SETS_OF_ADMIN,
  type StarterSetsOfAdmin,
  type StarterSourceRefusal
} from '../application/starter-sets-admin.js'

const CHANGED: DefaultsChanged = { changed: true }

const uuid = z.uuid()

const setAudited = ({ params, body }: AuditedCall): AuditedTarget => ({
  type: AUDIT_TARGET.Defaults,
  id: `starter-set:${params['language'] ?? ''}`,
  change: { ...(body as StarterOrder) }
})

const sourceAudited = ({ params, body }: AuditedCall): AuditedTarget => ({
  type: AUDIT_TARGET.Defaults,
  id: `starter-source:${params['sourceId'] ?? ''}`,
  change: { ...(body as StarterLanguages) }
})

/** The answer of a change of a set, or the HTTP error of its refusal. */
function answerOf(result: Result<true, StarterSourceRefusal>): DefaultsChanged {
  if (result.ok) return CHANGED
  switch (result.error) {
    case STARTER_NOT_FOUND:
      throw new NotFoundException('No such source')
    case STARTER_REFUSAL.NotGiven:
      throw new UnprocessableEntityException({
        code: API_ERROR_CODE.ValidationFailed,
        message: 'Only a source that an admin approved, and a feed that answers, can be given to new bots'
      })
    case STARTER_REFUSAL.Full:
      throw new ConflictException('A set holds no more sources than the most')
    case STARTER_REFUSAL.Changed:
      throw new ConflictException('The set was changed meanwhile; read it again')
  }
}

/** The starter sets of sources in the admin area (28.9): every route is for `defaults.manage`, and each change is in the audit log. */
@Controller('admin/defaults/starter-sets')
export class StarterSetsController {
  constructor(@Inject(STARTER_SETS_OF_ADMIN) private readonly sets: StarterSetsOfAdmin) {}

  @Get()
  @Requires(PERMISSION.DefaultsManage)
  read(): Answer<StarterSets> {
    return this.sets.read()
  }

  @Post('search')
  @HttpCode(200)
  @Requires(PERMISSION.DefaultsManage)
  search(@Body(new ZodValidationPipe(starterSearchSchema)) search: StarterSearch): Answer<StarterCandidates> {
    return this.sets.search(search)
  }

  @Put('sources/:sourceId')
  @Requires(PERMISSION.DefaultsManage)
  @Audited(AUDIT_ACTION.DefaultsStarterSource, sourceAudited)
  async changeSource(
    @Param('sourceId') sourceId: string,
    @Body(new ZodValidationPipe(starterLanguagesSchema)) { languages }: StarterLanguages
  ): Promise<DefaultsChanged> {
    if (!uuid.safeParse(sourceId).success) throw new NotFoundException('No such source')
    return answerOf(await this.sets.setLanguages(sourceId, languages))
  }

  @Put(':language')
  @Requires(PERMISSION.DefaultsManage)
  @Audited(AUDIT_ACTION.DefaultsStarterSet, setAudited)
  async changeSet(
    @Param('language') language: string,
    @Body(new ZodValidationPipe(starterOrderSchema)) { entries }: StarterOrder
  ): Promise<DefaultsChanged> {
    const named = offeredLanguageSchema.safeParse(language)
    if (!named.success) throw new NotFoundException('No such language')
    return answerOf(await this.sets.reorder(named.data, entries))
  }
}
