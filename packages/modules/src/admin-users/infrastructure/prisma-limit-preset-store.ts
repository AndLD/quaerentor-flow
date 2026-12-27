import { guestsPerBotSchema, limitOverrideSchema, sentenceLengthSchema } from '@quaerentor/contracts'
import { Prisma } from '../../generated/prisma/client.js'
import type { Database } from '../../database/index.js'
import {
  type LimitPresetStore,
  PRESET_REFUSAL,
  type PresetRefusal,
  type StoredPreset
} from '../application/limit-presets.js'

const UNIQUE_VIOLATION = 'P2002'
const NOT_FOUND = 'P2025'

const codeOf = (error: unknown): string | undefined =>
  error instanceof Prisma.PrismaClientKnownRequestError ? error.code : undefined

/** A preset as stored: one saved before I-227 names no sentence length, and one saved before task 22.5 no guests of a bot, each read as none. */
const storedLimitsSchema = limitOverrideSchema.extend({
  sentenceLength: sentenceLengthSchema.nullable().catch(null),
  guestsPerBot: guestsPerBotSchema.nullable().catch(null)
})

const presetOf = (row: { id: string; name: string; limits: unknown; updatedAt: Date }): StoredPreset => ({
  id: row.id,
  name: row.name,
  limits: storedLimitsSchema.parse(row.limits),
  updatedAt: row.updatedAt
})

/** The presets of limits in the store. */
export class PrismaLimitPresetStore implements LimitPresetStore {
  constructor(private readonly database: Database) {}

  async list(): Promise<StoredPreset[]> {
    return (await this.database.limitPreset.findMany({ orderBy: { name: 'asc' } })).map(presetOf)
  }

  async find(id: string): Promise<StoredPreset | null> {
    const row = await this.database.limitPreset.findUnique({ where: { id } })
    return row && presetOf(row)
  }

  async create({ id, name, limits, updatedAt }: StoredPreset): Promise<boolean> {
    try {
      await this.database.limitPreset.create({ data: { id, name, limits, updatedAt } })
      return true
    } catch (error) {
      if (codeOf(error) === UNIQUE_VIOLATION) return false
      throw error
    }
  }

  async update({ id, name, limits, updatedAt }: StoredPreset): Promise<PresetRefusal | null> {
    try {
      await this.database.limitPreset.update({ where: { id }, data: { name, limits, updatedAt } })
      return null
    } catch (error) {
      if (codeOf(error) === UNIQUE_VIOLATION) return PRESET_REFUSAL.NameTaken
      if (codeOf(error) === NOT_FOUND) return PRESET_REFUSAL.NotFound
      throw error
    }
  }

  async delete(id: string): Promise<boolean> {
    return (await this.database.limitPreset.deleteMany({ where: { id } })).count > 0
  }
}
