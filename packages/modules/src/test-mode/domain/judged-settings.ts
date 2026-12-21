import { createHash } from 'node:crypto'
import type { BotConfiguration } from '@quaerentor/contracts'

/** The value with the keys of every object in one order, so that the same settings always give the same text. */
function ordered(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(ordered)
  if (value === null || typeof value !== 'object') return value
  return Object.fromEntries(
    Object.entries(value)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([key, held]) => [key, ordered(held)])
  )
}

/**
 * What of a bot's settings is judged (record 0013): every word that steers what a run gathers and writes, the templates of its posts among
 * them. When it runs, how much it keeps and where it publishes are left out, so that changing them asks for no new judgement.
 */
export function judgedSettingsOf(configuration: BotConfiguration): string {
  const { description, language, topics, include, exclude, languageNotes, sources, destinations } = configuration
  const templates = destinations.map(({ template }) => template)
  return JSON.stringify(
    ordered({ description, language, topics, include, exclude, languageNotes, sources, templates })
  )
}

/** The hash of what is judged, by which a judgement is made once for the settings. */
export const settingsHashOf = (configuration: BotConfiguration): string =>
  createHash('sha256').update(judgedSettingsOf(configuration)).digest('hex')
