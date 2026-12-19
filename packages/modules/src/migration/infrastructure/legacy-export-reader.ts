import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { FEED_MISSING } from '@quaerentor/kernel'
import { z } from 'zod'
import type { LegacyData, LegacySettings } from '../domain/legacy-data.js'

/** The files of the owner, in the folder `config` of an export of 0.1.0. */
const OWNER_FILES = {
  topics: 'topics.json',
  searchCriteria: 'search-criteria.json',
  postTemplate: 'post-template.json',
  languageRules: 'language-rules.json',
  sources: 'sources.json'
} as const

/** The collections of 0.1.0's MongoDB, each exported by `mongoexport` to a file of the folder `store`, one JSON document to a line. */
const COLLECTIONS = {
  runs: 'search_runs',
  newsItems: 'news_items',
  posts: 'posts',
  settings: 'settings',
  candidates: 'candidates',
  outlets: 'outlets',
  feedStates: 'feed_states'
} as const

/** The export is not what the move reads: which file, which line, and what is wrong. */
export class LegacyExportInvalid extends Error {
  constructor(file: string, problem: string) {
    super(`The export of 0.1.0 is wrong at ${file}: ${problem}`)
    this.name = 'LegacyExportInvalid'
  }
}

/** MongoDB's extended JSON of a number or a date, in the canonical or the relaxed form, as the plain value. */
function revive(_key: string, value: unknown): unknown {
  if (typeof value !== 'object' || value === null) return value
  const record = value as Record<string, unknown>
  for (const name of ['$numberInt', '$numberLong', '$numberDouble']) {
    if (typeof record[name] === 'string') return Number(record[name])
  }
  if ('$date' in record) {
    return typeof record['$date'] === 'number' ? new Date(record['$date']).toISOString() : record['$date']
  }
  return value
}

const channelMessages = z.object({
  channel: z.object({ network: z.string(), address: z.string() }),
  messageIds: z.array(z.string())
})

const runSchema = z.object({
  id: z.string(),
  startedAt: z.coerce.date(),
  timeWindow: z.object({ from: z.coerce.date(), to: z.coerce.date() }),
  trigger: z.enum(['scheduled', 'manual']),
  outcome: z.enum(['succeeded', 'failed']).optional(),
  finishedAt: z.coerce.date().optional(),
  error: z.string().optional()
})

const legacyItemSchema = z.object({
  id: z.string(),
  runId: z.string(),
  title: z.string(),
  link: z.string(),
  source: z.string(),
  summary: z.string(),
  publishedAt: z.coerce.date(),
  foundBy: z.array(z.string()).default([]),
  placement: z.object({ topicId: z.string(), partId: z.string().optional() }),
  importance: z.number()
})

const postSchema = z.object({
  id: z.string(),
  runId: z.string(),
  state: z.enum(['composed', 'published', 'rejected', 'deleted']),
  composedAt: z.coerce.date(),
  publishedAt: z.coerce.date().optional(),
  deletedAt: z.coerce.date().optional(),
  messages: z.array(channelMessages).default([]),
  missed: z.array(channelMessages.extend({ reason: z.string() })).default([])
})

const outletSchema = z.object({
  domain: z.string(),
  state: z.enum(['active', 'off']),
  topics: z.array(z.string()).default([]),
  keptRuns: z.number().default(0),
  feedUrl: z.string().optional(),
  feedMissing: z.enum(FEED_MISSING).optional(),
  feedSearchedAt: z.coerce.date().optional(),
  feedByHand: z.boolean().optional(),
  addedByHand: z.boolean().optional(),
  addedByRun: z.string().optional(),
  addedAt: z.coerce.date()
})

const feedStateSchema = z.object({
  url: z.string(),
  answeredAt: z.coerce.date().optional(),
  failedAt: z.coerce.date().optional()
})

/** A document of the settings: the schedule's switch, its times, or the switch of a source (`source:<id>`). */
const settingSchema = z.object({
  id: z.string(),
  state: z.string().optional(),
  times: z.array(z.string()).optional(),
  enabled: z.boolean().optional()
})

const SOURCE_SETTING_PREFIX = 'source:'

function readLines(directory: string, collection: string): { file: string; lines: string[] } {
  const file = join(directory, 'store', `${collection}.jsonl`)
  try {
    return {
      file,
      lines: readFileSync(file, 'utf8')
        .split('\n')
        .filter((line) => line.trim() !== '')
    }
  } catch {
    throw new LegacyExportInvalid(file, 'it cannot be read; export every collection, an empty one gives an empty file')
  }
}

function documents<T>(directory: string, collection: string, schema: z.ZodType<T>): T[] {
  const { file, lines } = readLines(directory, collection)
  return lines.map((line, index) => {
    const where = `${file}, line ${String(index + 1)}`
    let parsed: unknown
    try {
      parsed = JSON.parse(line, revive)
    } catch {
      throw new LegacyExportInvalid(where, 'it is not JSON')
    }
    const result = schema.safeParse(parsed)
    if (!result.success) {
      const [issue] = result.error.issues
      throw new LegacyExportInvalid(
        where,
        `${(issue?.path ?? []).map(String).join('.')}: ${issue?.message ?? 'invalid'}`
      )
    }
    return result.data
  })
}

function settingsOf(directory: string): LegacySettings {
  const documentsOf = documents(directory, COLLECTIONS.settings, settingSchema)
  const times = documentsOf.find((setting) => setting.id === 'schedule-times')?.times
  return {
    schedulePaused: documentsOf.some((setting) => setting.id === 'schedule' && setting.state === 'paused'),
    ...(times === undefined || times.length === 0 ? {} : { scheduleTimes: times }),
    sourceSwitches: Object.fromEntries(
      documentsOf.flatMap((setting) =>
        setting.id.startsWith(SOURCE_SETTING_PREFIX) && typeof setting.enabled === 'boolean'
          ? [[setting.id.slice(SOURCE_SETTING_PREFIX.length), setting.enabled] as const]
          : []
      )
    )
  }
}

/** The values of an environment file: one `KEY=value` to a line, no quotes, `#` for a comment. */
export function parseEnvironmentFile(text: string): Record<string, string> {
  return Object.fromEntries(
    text.split('\n').flatMap((line) => {
      const trimmed = line.trim()
      const at = trimmed.indexOf('=')
      return trimmed === '' || trimmed.startsWith('#') || at < 1
        ? []
        : [[trimmed.slice(0, at).trim(), trimmed.slice(at + 1).trim()]]
    })
  )
}

function jsonFile(file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    throw new LegacyExportInvalid(file, 'it cannot be read as JSON')
  }
}

/**
 * Reads an export of 0.1.0: `config/` with the five files the owner edited, `store/` with each collection of its MongoDB exported by
 * `mongoexport` (one JSON document to a line), and the environment file of its process. The service reads files, not MongoDB, so the
 * move needs no driver of it, and the export is a copy on which the owner can try the move as often as needed.
 */
export function readLegacyExport(directory: string, environmentFile: string): LegacyData {
  let environmentText: string
  try {
    environmentText = readFileSync(environmentFile, 'utf8')
  } catch {
    throw new LegacyExportInvalid(environmentFile, 'the environment file cannot be read')
  }
  const files = Object.fromEntries(
    Object.entries(OWNER_FILES).map(([name, fileName]) => [name, jsonFile(join(directory, 'config', fileName))])
  ) as unknown as LegacyData['files']
  return {
    files,
    environment: parseEnvironmentFile(environmentText),
    settings: settingsOf(directory),
    runs: documents(directory, COLLECTIONS.runs, runSchema),
    newsItems: documents(directory, COLLECTIONS.newsItems, legacyItemSchema),
    posts: documents(directory, COLLECTIONS.posts, postSchema),
    outlets: documents(directory, COLLECTIONS.outlets, outletSchema),
    feedStates: documents(directory, COLLECTIONS.feedStates, feedStateSchema),
    untransferred: { candidates: readLines(directory, COLLECTIONS.candidates).lines.length }
  }
}
