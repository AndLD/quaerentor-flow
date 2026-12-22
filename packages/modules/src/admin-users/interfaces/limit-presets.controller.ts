import {
  ConflictException,
  Controller,
  Delete,
  Get,
  Inject,
  NotFoundException,
  Param,
  Post,
  Put,
  Body
} from '@nestjs/common'
import {
  API_ERROR_CODE,
  AUDIT_ACTION,
  AUDIT_TARGET,
  type LimitPreset,
  type LimitPresetList,
  PERMISSION,
  type SaveLimitPreset,
  saveLimitPresetSchema
} from '@quaerentor/contracts'
import type { Result } from '@quaerentor/kernel'
import { z } from 'zod'
import {
  Audited,
  type AuditedCall,
  AuditNote,
  type AuditNoter,
  type AuditedTarget,
  Requires
} from '../../access/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { LIMIT_PRESETS, type LimitPresets, PRESET_REFUSAL, type PresetRefusal } from '../application/limit-presets.js'

const uuid = z.uuid()

/** An id of the path, or 404 for one that cannot be an id. */
function idOf(value: string): string {
  if (!uuid.safeParse(value).success) throw new NotFoundException('No such preset')
  return value
}

/** The HTTP error of a refused change of a preset. */
function refusal(refused: PresetRefusal): Error {
  return refused === PRESET_REFUSAL.NotFound
    ? new NotFoundException('No such preset')
    : new ConflictException({
        code: API_ERROR_CODE.LimitPresetNameTaken,
        message: 'Another preset of limits has the name'
      })
}

/** What the log keeps of a preset made or changed: its name and the limits it names. */
const presetAudited = ({ answer }: AuditedCall): AuditedTarget => {
  const { id, name, limits } = answer as LimitPreset
  return { type: AUDIT_TARGET.LimitPreset, id, change: { name, limits } }
}

/** What a preset that was kept answers, or the HTTP error of its refusal. */
function kept(result: Result<LimitPreset, PresetRefusal>): LimitPreset {
  if (!result.ok) throw refusal(result.error)
  return result.value
}

/** The presets of limits (task 13.19): every route needs `users.limits`. */
@Controller('admin/limit-presets')
@Requires(PERMISSION.UsersLimits)
export class LimitPresetsController {
  constructor(@Inject(LIMIT_PRESETS) private readonly presets: LimitPresets) {}

  @Get()
  list(): Answer<LimitPresetList> {
    return this.presets.list().then((presets) => ({ presets }))
  }

  @Post()
  @Audited(AUDIT_ACTION.LimitPresetCreate, presetAudited)
  create(@Body(new ZodValidationPipe(saveLimitPresetSchema)) body: SaveLimitPreset): Answer<LimitPreset> {
    return this.presets.create(body).then(kept)
  }

  @Put(':presetId')
  @Audited(AUDIT_ACTION.LimitPresetUpdate, presetAudited)
  update(
    @Param('presetId') presetId: string,
    @Body(new ZodValidationPipe(saveLimitPresetSchema)) body: SaveLimitPreset
  ): Answer<LimitPreset> {
    return this.presets.update(idOf(presetId), body).then(kept)
  }

  @Delete(':presetId')
  @Audited(AUDIT_ACTION.LimitPresetDelete, ({ params, note }) => ({
    type: AUDIT_TARGET.LimitPreset,
    id: params['presetId'] ?? null,
    change: note
  }))
  delete(@Param('presetId') presetId: string, @AuditNote() note: AuditNoter): Answer<{ deleted: true }> {
    const id = idOf(presetId)
    return this.presets.find(id).then(async (found) => {
      // Once it is gone, nothing says what it was called
      note({ name: found?.name })
      if (!(await this.presets.delete(id))) throw refusal(PRESET_REFUSAL.NotFound)
      return { deleted: true as const }
    })
  }
}
