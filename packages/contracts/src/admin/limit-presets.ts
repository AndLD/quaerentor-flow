import { z } from 'zod'
import { limitOverrideSchema } from './users.js'

// The presets of limits (task 13.19): a name and, for each limit it names, a number or unlimited. Applying one copies what it names to a user's
// raised limits; a limit it leaves out (none) stays as it was for the user.

/** The longest name of a preset. */
export const LIMIT_PRESET_NAME_MAX = 60

export const limitPresetSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  limits: limitOverrideSchema,
  updatedAt: z.iso.datetime()
})

export const limitPresetListSchema = z.object({ presets: z.array(limitPresetSchema) })

/** A preset to keep: it names at least one limit. */
export const saveLimitPresetSchema = z
  .strictObject({
    name: z.string().trim().min(1).max(LIMIT_PRESET_NAME_MAX),
    limits: limitOverrideSchema
  })
  .refine(({ limits }) => Object.values(limits).some((limit) => limit !== null), {
    error: 'must name at least one limit',
    path: ['limits']
  })

/** Which preset to apply to a user. */
export const applyLimitPresetSchema = z.strictObject({ presetId: z.uuid() })

export const limitPresetDeletedSchema = z.object({ deleted: z.literal(true) })

export type LimitPreset = z.infer<typeof limitPresetSchema>
export type LimitPresetList = z.infer<typeof limitPresetListSchema>
export type SaveLimitPreset = z.infer<typeof saveLimitPresetSchema>
export type ApplyLimitPreset = z.infer<typeof applyLimitPresetSchema>
