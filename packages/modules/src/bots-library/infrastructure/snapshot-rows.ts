import { COVER_COLOR, type CoverColor, LIBRARY_KIND } from '@quaerentor/contracts'
import { z } from 'zod'
import type { Prisma } from '../../generated/prisma/client.js'
import {
  type BotSnapshots,
  SNAPSHOT_STATUS,
  type SnapshotStatus,
  type StoredSnapshot
} from '../application/bots-library-store.js'
import { snapshotChannelsOf } from '../application/public-channels.js'
import { settingsOfStored } from '../application/snapshot-content.js'

export interface SnapshotRow {
  readonly id: string
  readonly status: string
  readonly madeAt: Date
  readonly botVersion: number
  readonly fingerprint: string
  readonly name: string
  readonly tags: string[]
  readonly description: string
  readonly imageKey: string | null
  readonly coverImageKey: string | null
  readonly coverColor: string | null
  readonly settings: unknown
  readonly sources: unknown
  readonly channels: unknown
}

export const colorOf = (color: string | null): CoverColor | null =>
  Object.values(COVER_COLOR).find((known) => known === color) ?? null
const statusOf = (status: string): SnapshotStatus =>
  Object.values(SNAPSHOT_STATUS).find((known) => known === status) ?? SNAPSHOT_STATUS.Earlier

const storedSourcesSchema = z.array(
  z.object({
    kind: z.enum(Object.values(LIBRARY_KIND)),
    address: z.string(),
    name: z.string(),
    // A snapshot made before I-201 does not say it
    found: z.boolean().default(false)
  })
)

/** What a snapshot with nothing but its fingerprint keeps (a public one that was replaced). */
export const EARLIER = {
  status: SNAPSHOT_STATUS.Earlier,
  name: '',
  tags: [],
  tagKeys: [],
  language: null,
  description: '',
  imageKey: null,
  coverImageKey: null,
  coverColor: null,
  settings: {},
  sources: [],
  channels: []
} as const satisfies Prisma.BotSnapshotUpdateInput

/** The columns of a snapshot that a read takes. */
export const SNAPSHOT_SELECT = {
  id: true,
  status: true,
  madeAt: true,
  botVersion: true,
  fingerprint: true,
  name: true,
  tags: true,
  description: true,
  imageKey: true,
  coverImageKey: true,
  coverColor: true,
  settings: true,
  sources: true,
  channels: true
} as const satisfies Prisma.BotSnapshotSelect

export function snapshotOf(row: SnapshotRow): StoredSnapshot {
  const settings = settingsOfStored(row.settings)
  const sources = storedSourcesSchema.safeParse(row.sources)
  return {
    id: row.id,
    status: statusOf(row.status),
    madeAt: row.madeAt,
    botVersion: row.botVersion,
    fingerprint: row.fingerprint,
    content:
      settings === null || !sources.success
        ? null
        : {
            name: row.name,
            tags: row.tags,
            description: row.description,
            imageKey: row.imageKey,
            coverImageKey: row.coverImageKey,
            coverColor: colorOf(row.coverColor),
            settings,
            sources: sources.data,
            channels: snapshotChannelsOf(row.channels)
          }
  }
}

export const snapshotsOf = (rows: readonly SnapshotRow[]): BotSnapshots => ({
  public: rows.filter(({ status }) => status === SNAPSHOT_STATUS.Public).map(snapshotOf)[0] ?? null,
  waiting: rows.filter(({ status }) => status === SNAPSHOT_STATUS.Waiting).map(snapshotOf)[0] ?? null
})

/** The pictures that a snapshot's row holds. */
export const keysOf = (row: { imageKey: string | null; coverImageKey: string | null }): string[] =>
  [row.imageKey, row.coverImageKey].filter((key) => key !== null)
