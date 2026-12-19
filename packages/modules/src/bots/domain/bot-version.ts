/** The version of a new bot's configuration; every save makes the next one (record 0002, rule 4). */
export const FIRST_VERSION = 1

export const nextVersion = (version: number): number => version + 1

/** What a new bot takes from its user when its configuration leaves it out (the product's bots, Language). */
export interface OwnerDefaults {
  readonly language: string
  readonly timeZone: string
}

/** A new bot's configuration with its user's language and time zone where it names none. */
export function withOwnerDefaults<Configuration extends { readonly language?: string; readonly timeZone?: string }>(
  configuration: Configuration,
  owner: OwnerDefaults
): Configuration & OwnerDefaults {
  return {
    ...configuration,
    language: configuration.language ?? owner.language,
    timeZone: configuration.timeZone ?? owner.timeZone
  }
}
