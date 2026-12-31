import { z } from 'zod'

// The one switch of the service that says whether the bots take new sources by themselves (28.8): on at first. Off, no bot takes a new site, whatever its own
// checkbox says; the sources that a bot has stay and are read, and each bot's own choice is kept.

export const outletSettingsSchema = z.strictObject({ botsTakeSources: z.boolean() })
export type OutletSettings = z.infer<typeof outletSettingsSchema>
