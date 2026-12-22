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
import { z } from 'zod'
import {
  Audited,
  type AuditedCall,
  AuditNote,
  type AuditNoter,
  type AuditedTarget,
  Requires
} from '../../access/index.js'
import { ZodValidationPipe } from '../../nest/index.js'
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

/** The presets of limits (task 13.19): every route needs `users.limits`. */
@Controller('admin/limit-presets')
@Requires(PERMISSION.UsersLimits)
export class LimitPresetsController {
  constructor(@Inject(LIMIT_PRESETS) private readonly presets: LimitPresets) {}

  @Get()
  async list(): Promise<LimitPresetList> {
    return { presets: await this.presets.list() }
  }

  @Post()
  @Audited(AUDIT_ACTION.LimitPresetCreate, presetAudited)
  async create(@Body(new ZodValidationPipe(saveLimitPresetSchema)) body: SaveLimitPreset): Promise<LimitPreset> {
    const made = await this.presets.create(body)
    if (!made.ok) throw refusal(made.error)
    return made.value
  }

  @Put(':presetId')
  @Audited(AUDIT_ACTION.LimitPresetUpdate, presetAudited)
  async update(
    @Param('presetId') presetId: string,
    @Body(new ZodValidationPipe(saveLimitPresetSchema)) body: SaveLimitPreset
  ): Promise<LimitPreset> {
    const changed = await this.presets.update(idOf(presetId), body)
    if (!changed.ok) throw refusal(changed.error)
    return changed.value
  }

  @Delete(':presetId')
  @Audited(AUDIT_ACTION.LimitPresetDelete, ({ params, note }) => ({
    type: AUDIT_TARGET.LimitPreset,
    id: params['presetId'] ?? null,
    change: note
  }))
  async delete(@Param('presetId') presetId: string, @AuditNote() note: AuditNoter): Promise<{ deleted: true }> {
    const id = idOf(presetId)
    // Once it is gone, nothing says what it was called
    note({ name: (await this.presets.find(id))?.name })
    if (!(await this.presets.delete(id))) throw refusal(PRESET_REFUSAL.NotFound)
    return { deleted: true as const }
  }
}
