import {
  type LimitPresetStore,
  PRESET_REFUSAL,
  type PresetRefusal,
  type StoredPreset
} from '../../src/admin-users/application/limit-presets.js'

/** The presets of limits in memory, with the unique name that the store keeps. */
export class MemoryLimitPresets implements LimitPresetStore {
  readonly presets = new Map<string, StoredPreset>()

  list(): Promise<StoredPreset[]> {
    return Promise.resolve([...this.presets.values()].sort((a, b) => a.name.localeCompare(b.name)))
  }

  find(id: string): Promise<StoredPreset | null> {
    return Promise.resolve(this.presets.get(id) ?? null)
  }

  create(preset: StoredPreset): Promise<boolean> {
    if ([...this.presets.values()].some(({ name }) => name === preset.name)) return Promise.resolve(false)
    this.presets.set(preset.id, preset)
    return Promise.resolve(true)
  }

  update(preset: StoredPreset): Promise<PresetRefusal | null> {
    if (!this.presets.has(preset.id)) return Promise.resolve(PRESET_REFUSAL.NotFound)
    if ([...this.presets.values()].some(({ id, name }) => id !== preset.id && name === preset.name)) {
      return Promise.resolve(PRESET_REFUSAL.NameTaken)
    }
    this.presets.set(preset.id, preset)
    return Promise.resolve(null)
  }

  delete(id: string): Promise<boolean> {
    return Promise.resolve(this.presets.delete(id))
  }
}
