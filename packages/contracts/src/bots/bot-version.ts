import { z } from 'zod'

/** Who made a version of a bot (I-202): its user, an admin in the user's name, or the service by itself (the sources that the runs found). */
export const VERSION_AUTHOR = { User: 'user', Admin: 'admin', Service: 'service' } as const
export type VersionAuthor = (typeof VERSION_AUTHOR)[keyof typeof VERSION_AUTHOR]

/** What a version changed over the one before it (I-202): the settings, the name, the sources beside them, or what the public page shows (description, image, cover). */
export const VERSION_CHANGE = { Settings: 'settings', Name: 'name', Sources: 'sources', Profile: 'profile' } as const
export type VersionChange = (typeof VERSION_CHANGE)[keyof typeof VERSION_CHANGE]

/** A source that stands beside a version's settings (I-202): a site, chosen or found, or a feed of the settings that its user keeps private. */
export const versionSourceSchema = z.strictObject({
  kind: z.string(),
  address: z.string(),
  /** Whether its user keeps it from the public (I-197). */
  private: z.boolean()
})
export type VersionSource = z.infer<typeof versionSourceSchema>

/** What a version changed in the sources: the addresses that came in (with the run that found each, when one did) and those that went. */
export const sourcesChangeSchema = z.strictObject({
  added: z.array(versionSourceSchema.extend({ runId: z.string().nullable() })),
  removed: z.array(versionSourceSchema)
})
export type SourcesChange = z.infer<typeof sourcesChangeSchema>

/** The sources that the service added or took away by itself in one version of a bot, and when: what the cabinet tells under "sources added automatically" (I-202). */
export const automaticSourcesSchema = z.object({
  changes: z.array(
    z.object({
      version: z.number().int(),
      at: z.iso.datetime(),
      added: z.array(z.object({ kind: z.string(), address: z.string(), runId: z.string().nullable() })),
      removed: z.array(z.object({ kind: z.string(), address: z.string() }))
    })
  )
})
export type AutomaticSources = z.infer<typeof automaticSourcesSchema>
