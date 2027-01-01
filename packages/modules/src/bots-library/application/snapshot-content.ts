import {
  type BotConfiguration,
  type CoverColor,
  LIBRARY_DIFFERENCE,
  LIBRARY_KIND,
  type LibraryDifference,
  SNAPSHOT_SETTING_KEYS,
  SOURCE_KIND,
  type SnapshotSettings,
  settingsAreasOf,
  snapshotSettingsOf,
  snapshotSettingsSchema,
  tagKeyOf
} from '@quaerentor/contracts'
import { isDeepStrictEqual } from 'node:util'
import { normalizedAddress, type PublicSource } from '../../library/index.js'
import { ownChannelsPattern, withoutOwnChannels } from './own-channels.js'
import { type ChosenChannel, type SnapshotChannel, snapshotChannelsFrom } from './public-channels.js'

// **What the public sees of a bot** (I-199), in one place: the snapshot's content is the bot's name, tags, description, pictures, the settings that
// `snapshotSettingsOf` of the contracts lists field by field, and the sources of the library that the bot uses. The public page, the card, the
// search, the landing page and the copy read a snapshot of it and never the bot; this is also all that a difference between the bot and its
// snapshot is read from. A field of the configuration that is not on that list is not public, and a save of it changes nothing for the public.

/** What a snapshot holds of a bot. */
export interface SnapshotContent {
  readonly name: string
  /** The tags as the user wrote them. */
  readonly tags: readonly string[]
  /** The description of the public profile. */
  readonly description: string
  readonly imageKey: string | null
  readonly coverImageKey: string | null
  readonly coverColor: CoverColor | null
  readonly settings: SnapshotSettings
  readonly sources: readonly PublicSource[]
  /** The Telegram channels that its owner chose to show, each with the link its button leads to (I-243); the one exception to "no channel is public". */
  readonly channels: readonly SnapshotChannel[]
}

/** The keys of a snapshot's tags, by which the search finds the bot: each tag trimmed and in lower case. */
export const tagKeysOf = (tags: readonly string[]): string[] => [...new Set(tags.map(tagKeyOf))]

/** What the library says of a bot's sources: those it shows for the bot, and the addresses of the bot's feeds that its user keeps private (I-197). */
export interface SourcesView {
  readonly shown: readonly PublicSource[]
  readonly privateFeeds: ReadonlySet<string>
}

/** The address of a feed as the library holds it. */
const feedKeyOf = (url: string): string => normalizedAddress(LIBRARY_KIND.Feed, url) ?? url

/**
 * What the bot as it is saved gives for a snapshot. Every text is as its author typed it, but the bot's own channels are taken out by their exact names
 * (`own-channels.ts`), and a feed that is private is left out of the sources (`snapshotSettingsOf`).
 */
export function liveContentOf(live: {
  readonly name: string
  readonly configuration: BotConfiguration
  readonly description: string
  readonly imageKey: string | null
  readonly coverImageKey: string | null
  readonly coverColor: CoverColor | null
  readonly sources: SourcesView
  /** The channels that the owner switched on, as the profile keeps them: those that are still live channels of the bot are in the snapshot (I-243). */
  readonly channels?: readonly ChosenChannel[]
}): SnapshotContent {
  const channels = ownChannelsPattern(live.configuration.destinations)
  const own = <Value>(value: Value): Value => withoutOwnChannels(value, channels)
  return {
    name: own(live.name),
    tags: own(live.configuration.tags),
    description: own(live.description),
    imageKey: live.imageKey,
    coverImageKey: live.coverImageKey,
    coverColor: live.coverColor,
    settings: own(snapshotSettingsOf(live.configuration, (url) => live.sources.privateFeeds.has(feedKeyOf(url)))),
    sources: publicSourcesOf(live.configuration, live.sources.shown).map(({ kind, address, name, found }) => ({
      kind,
      address,
      name: own(name),
      found
    })),
    channels: snapshotChannelsFrom(live.channels ?? [], live.configuration)
  }
}

/** The settings of a stored snapshot; nothing when they cannot be read (such a bot is not public, and nothing is guessed). */
export function settingsOfStored(stored: unknown): SnapshotSettings | null {
  const read = snapshotSettingsSchema.safeParse(stored)
  return read.success ? read.data : null
}

/** A value as the store gives it back: what a round trip through JSON does to it, so that a stored and a fresh value compare. */
const plain = <Value>(value: Value): Value => JSON.parse(JSON.stringify(value)) as Value

const differs = (first: unknown, second: unknown): boolean => !isDeepStrictEqual(plain(first), plain(second))

/**
 * What a bot as it is saved differs in from a snapshot, by the places of the page, in the order the page lists them; nothing when they are the same
 * for the public. The places of the settings are told by `settingsAreasOf` of the contracts, which the history of a bot's versions reads too (I-204), so
 * that a place is named alike wherever it is. `sameFingerprint` says whether the settings of the two have the same fingerprint: when the places say
 * nothing but the fingerprints differ, the difference is `other`, so that the button is offered and the runs made with the new settings can be shown.
 */
export function differencesOf(
  live: SnapshotContent,
  snapshot: SnapshotContent,
  sameFingerprint: boolean
): LibraryDifference[] {
  const settings = new Set<LibraryDifference>(settingsAreasOf(live.settings, snapshot.settings))
  const checks: readonly (readonly [LibraryDifference, boolean])[] = [
    [LIBRARY_DIFFERENCE.Name, differs(live.name, snapshot.name)],
    [
      LIBRARY_DIFFERENCE.Tags,
      differs(tagKeysOf(live.tags), tagKeysOf(snapshot.tags)) || differs(live.tags, snapshot.tags)
    ],
    [LIBRARY_DIFFERENCE.Description, live.description !== snapshot.description],
    [LIBRARY_DIFFERENCE.Image, live.imageKey !== snapshot.imageKey],
    [
      LIBRARY_DIFFERENCE.Cover,
      live.coverImageKey !== snapshot.coverImageKey || live.coverColor !== snapshot.coverColor
    ],
    [LIBRARY_DIFFERENCE.Language, settings.has(LIBRARY_DIFFERENCE.Language)],
    [LIBRARY_DIFFERENCE.Gathers, settings.has(LIBRARY_DIFFERENCE.Gathers)],
    [LIBRARY_DIFFERENCE.Topics, settings.has(LIBRARY_DIFFERENCE.Topics)],
    [LIBRARY_DIFFERENCE.Words, settings.has(LIBRARY_DIFFERENCE.Words)],
    [LIBRARY_DIFFERENCE.Exclusions, settings.has(LIBRARY_DIFFERENCE.Exclusions)],
    [LIBRARY_DIFFERENCE.Notes, settings.has(LIBRARY_DIFFERENCE.Notes)],
    [LIBRARY_DIFFERENCE.Schedule, settings.has(LIBRARY_DIFFERENCE.Schedule)],
    [LIBRARY_DIFFERENCE.Limits, settings.has(LIBRARY_DIFFERENCE.Limits)],
    [LIBRARY_DIFFERENCE.Templates, settings.has(LIBRARY_DIFFERENCE.Templates)],
    [LIBRARY_DIFFERENCE.Requests, settings.has(LIBRARY_DIFFERENCE.Requests)],
    [
      LIBRARY_DIFFERENCE.Sources,
      differs(sourcesKey(live.sources), sourcesKey(snapshot.sources)) || settings.has(LIBRARY_DIFFERENCE.Sources)
    ],
    [LIBRARY_DIFFERENCE.PublicChannels, differs(live.channels, snapshot.channels)]
  ]
  const found = checks.flatMap(([area, changed]) => (changed ? [area] : []))
  return found.length === 0 && !sameFingerprint ? [LIBRARY_DIFFERENCE.Other] : found
}

/** The sources as a set: the order that the library lists them in does not make a difference. */
const sourcesKey = (sources: readonly PublicSource[]): string[] =>
  sources.map(({ kind, address, name, found }) => `${kind}\n${address}\n${name}\n${String(found)}`).sort()

/**
 * The fingerprint of a version as the store computes it, in SQL over the stored columns of the version (so that one query says which runs of
 * a bot were made with published settings): the same fields as `snapshotSettingsOf`, hashed, and the sources that stand beside them (I-202: the sites of
 * the bot and its private feeds, with their marks). The sources of the bot's search are among the fields, private feeds too: the fingerprint tells which
 * version a run was made with, not what the public sees. `configuration` and `sources` are the SQL names of the stored columns.
 */
export function fingerprintSql(configuration: string, sources: string): string {
  const fields = SNAPSHOT_SETTING_KEYS.map((key) => `'${key}', ${configuration}->'${key}'`).join(', ')
  // The destinations are not in a snapshot but their networks and templates are, in order
  const templates = `(select coalesce(jsonb_agg(jsonb_build_object('network', d->'network', 'template', d->'template')), '[]'::jsonb) from jsonb_array_elements(coalesce(${configuration}->'destinations', '[]'::jsonb)) as d)`
  return `md5(jsonb_build_object(${fields}, 'templates', ${templates}, 'sites', coalesce(${sources}, '[]'::jsonb))::text)`
}

/**
 * The sources of the library that a snapshot shows for a bot: those that the library suggests for it, but a feed only while a source of the bot's
 * live settings holds it (a feed added in a draft is in the library's table at once, and is not the bot's yet).
 */
export function publicSourcesOf(configuration: BotConfiguration, suggested: readonly PublicSource[]): PublicSource[] {
  const liveFeeds = new Set(
    configuration.sources.sources.flatMap((source) =>
      source.kind === SOURCE_KIND.Rss
        ? source.feeds.map(({ url }) => normalizedAddress(LIBRARY_KIND.Feed, url) ?? url)
        : []
    )
  )
  return suggested.filter(({ kind, address }) => kind !== LIBRARY_KIND.Feed || liveFeeds.has(address))
}
