import { type LimitPreset, type SaveLimitPreset } from '@quaerentor/contracts'
import { type Clock, failed, type Result, succeeded } from '@quaerentor/kernel'

/** The token of `LimitPresets` among the providers. */
export const LIMIT_PRESETS = Symbol('LimitPresets')

/** Why a preset was not kept. */
export const PRESET_REFUSAL = { NotFound: 'not-found', NameTaken: 'name-taken' } as const
export type PresetRefusal = (typeof PRESET_REFUSAL)[keyof typeof PRESET_REFUSAL]

/** A preset as the store keeps it. */
export interface StoredPreset extends Omit<LimitPreset, 'updatedAt'> {
  readonly updatedAt: Date
}

/** The store of the presets of limits. */
export interface LimitPresetStore {
  /** Every preset, by name. */
  list(): Promise<StoredPreset[]>
  find(id: string): Promise<StoredPreset | null>
  /** Keeps a new preset; false when another has its name. */
  create(preset: StoredPreset): Promise<boolean>
  /** Replaces a preset's name and limits; not found when there is none of the id, name taken when another has the name. */
  update(preset: StoredPreset): Promise<PresetRefusal | null>
  /** Deletes a preset; false when there is none of the id. */
  delete(id: string): Promise<boolean>
}

const presetOf = ({ updatedAt, ...rest }: StoredPreset): LimitPreset => ({
  ...rest,
  updatedAt: updatedAt.toISOString()
})

/**
 * The presets of limits that the admins keep (task 13.19). A preset is only a named set of limits: applying one copies what it names to a
 * user, so changing or deleting one changes no user.
 */
export class LimitPresets {
  constructor(
    private readonly store: LimitPresetStore,
    private readonly clock: Clock,
    private readonly newId: () => string
  ) {}

  async list(): Promise<LimitPreset[]> {
    return (await this.store.list()).map(presetOf)
  }

  async find(id: string): Promise<LimitPreset | null> {
    const found = await this.store.find(id)
    return found && presetOf(found)
  }

  async create({ name, limits }: SaveLimitPreset): Promise<Result<LimitPreset, PresetRefusal>> {
    const preset: StoredPreset = { id: this.newId(), name, limits, updatedAt: this.clock.now() }
    return (await this.store.create(preset)) ? succeeded(presetOf(preset)) : failed(PRESET_REFUSAL.NameTaken)
  }

  async update(id: string, { name, limits }: SaveLimitPreset): Promise<Result<LimitPreset, PresetRefusal>> {
    const preset: StoredPreset = { id, name, limits, updatedAt: this.clock.now() }
    const refused = await this.store.update(preset)
    return refused === null ? succeeded(presetOf(preset)) : failed(refused)
  }

  async delete(id: string): Promise<boolean> {
    return this.store.delete(id)
  }
}
