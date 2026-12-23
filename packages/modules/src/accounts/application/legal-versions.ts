import { randomUUID } from 'node:crypto'
import {
  baselineEffectiveAt,
  LEGAL_DOCUMENTS,
  LEGAL_SCHEDULE_DAYS,
  LEGAL_VERSIONS,
  type LegalDocument,
  type LegalPageVersion,
  type LegalPublished,
  type LegalSummary,
  type LegalTexts
} from '@quaerentor/contracts'
import type { Clock } from '@quaerentor/kernel'

/** The token of `LegalVersionBook` among the providers. */
export const LEGAL_VERSION_BOOK = Symbol('LegalVersionBook')

const DAY_MS = 86_400_000

/** A version an admin published, as the store keeps it, without its texts (which only a page that shows them reads). */
export interface StoredLegalVersion {
  readonly document: LegalDocument
  readonly version: string
  readonly effectiveAt: Date
  readonly publishedAt: Date
  readonly summary: LegalSummary
}

export interface NewLegalVersion extends StoredLegalVersion {
  readonly id: string
  readonly texts: LegalTexts
  /** The admin who published it. */
  readonly publishedBy: string
}

/** Where the published versions are kept (task 14.11). */
export interface LegalVersionStore {
  /** Every published version of every page, without the texts. */
  list(): Promise<readonly StoredLegalVersion[]>
  textsOf(document: LegalDocument, version: string): Promise<LegalTexts | null>
  add(row: NewLegalVersion): Promise<void>
  /** Deletes a version that has not taken effect by `now`; false when there is none. */
  removeScheduled(document: LegalDocument, version: string, now: Date): Promise<boolean>
}

/** A version of a page, the first one (the website's content file) included. `publishedAt` and `summary` are none for the first. */
export interface LegalVersionEntry {
  readonly version: string
  readonly effectiveAt: Date
  readonly publishedAt: Date | null
  readonly summary: LegalSummary | null
}

/** The versions of a page, oldest first: the content file's version is always the first. */
export type LegalHistory = readonly [LegalVersionEntry, ...LegalVersionEntry[]]

export type LegalPublishRefusal = 'not_after_newest' | 'too_far'

/** A new version was refused: its time is not after the newest version's, or is too far ahead. */
export class LegalVersionRefused extends Error {
  constructor(readonly reason: LegalPublishRefusal) {
    super(
      reason === 'too_far'
        ? `A version may be scheduled ${String(LEGAL_SCHEDULE_DAYS)} days ahead at most`
        : 'A new version must take effect after the newest version of the page'
    )
    this.name = 'LegalVersionRefused'
  }
}

export type LegalCancelResult = 'cancelled' | 'not_found' | 'took_effect'

/**
 * The versions of the legal pages (task 14.11). The first version of each page is the website's content file; an admin publishes the next
 * ones, each with the time it takes effect, and none is changed or deleted once it took effect. The version in force of a page is the newest
 * one whose time has come; the terms and the privacy policy in force are the ones a user accepts.
 */
export class LegalVersionBook {
  constructor(
    private readonly store: LegalVersionStore,
    private readonly clock: Clock
  ) {}

  /** Every version of a page, oldest first, the first (the content file) before them. */
  async history(document: LegalDocument): Promise<LegalHistory> {
    return entriesOf(document, await this.store.list())
  }

  /** The versions of every page, as the admin area lists them. */
  async histories(): Promise<ReadonlyMap<LegalDocument, LegalHistory>> {
    const rows = await this.store.list()
    return new Map(LEGAL_DOCUMENTS.map((document) => [document, entriesOf(document, rows)]))
  }

  /** The version in force of each page. */
  async inForce(): Promise<Record<LegalDocument, string>> {
    const now = this.clock.now()
    const rows = await this.store.list()
    return {
      terms: inForceOf(entriesOf('terms', rows), now).version,
      privacy: inForceOf(entriesOf('privacy', rows), now).version,
      cookies: inForceOf(entriesOf('cookies', rows), now).version
    }
  }

  /** The version in force of a page with its texts; none for the first version, whose text is the website's content file. */
  async page(document: LegalDocument): Promise<LegalPageVersion> {
    const current = inForceOf(await this.history(document), this.clock.now())
    const texts = current.publishedAt === null ? null : await this.store.textsOf(document, current.version)
    return { document, version: current.version, effectiveAt: current.effectiveAt.toISOString(), texts }
  }

  /** Publishes a version that takes effect at `effectiveAt` (now when none, or when it is past); throws a `LegalVersionRefused`. */
  async publish(
    document: LegalDocument,
    admin: string,
    texts: LegalTexts,
    summary: LegalSummary,
    effectiveAt?: Date
  ): Promise<LegalPublished> {
    const now = this.clock.now()
    const at = effectiveAt === undefined || effectiveAt < now ? now : effectiveAt
    if (at.getTime() > now.getTime() + LEGAL_SCHEDULE_DAYS * DAY_MS) throw new LegalVersionRefused('too_far')
    const history = entriesOf(document, await this.store.list())
    const newest = history[history.length - 1] ?? history[0]
    if (at <= newest.effectiveAt) throw new LegalVersionRefused('not_after_newest')
    const version = versionOf(
      at,
      history.map((entry) => entry.version)
    )
    await this.store.add({
      id: randomUUID(),
      document,
      version,
      texts,
      summary,
      effectiveAt: at,
      publishedAt: now,
      publishedBy: admin
    })
    return { document, version, effectiveAt: at.toISOString() }
  }

  /** Cancels a version that has not taken effect; one that took effect, or the first, stays. */
  async cancel(document: LegalDocument, version: string): Promise<LegalCancelResult> {
    const now = this.clock.now()
    const entry = (await this.history(document)).find((candidate) => candidate.version === version)
    if (entry === undefined) return 'not_found'
    if (entry.publishedAt === null || entry.effectiveAt <= now) return 'took_effect'
    return (await this.store.removeScheduled(document, version, now)) ? 'cancelled' : 'took_effect'
  }
}

/** The versions of a page, oldest first, as the rows say them with the first version before. */
function entriesOf(document: LegalDocument, rows: readonly StoredLegalVersion[]): LegalHistory {
  const first: LegalVersionEntry = {
    version: LEGAL_VERSIONS[document],
    effectiveAt: new Date(baselineEffectiveAt(document)),
    publishedAt: null,
    summary: null
  }
  const later = rows
    .filter((row) => row.document === document)
    .map(({ version, effectiveAt, publishedAt, summary }) => ({ version, effectiveAt, publishedAt, summary }))
    .sort((left, right) => left.effectiveAt.getTime() - right.effectiveAt.getTime())
  return [first, ...later]
}

/** The newest version whose time has come; the first one always has. */
function inForceOf(history: LegalHistory, now: Date): LegalVersionEntry {
  const taken = history.filter((entry) => entry.effectiveAt <= now)
  return taken[taken.length - 1] ?? history[0]
}

/** The day it takes effect, with a counter after it when the page has another version of that day. */
function versionOf(at: Date, taken: readonly string[]): string {
  const day = at.toISOString().slice(0, 10)
  if (!taken.includes(day)) return day
  let counter = 2
  while (taken.includes(`${day}.${String(counter)}`)) counter += 1
  return `${day}.${String(counter)}`
}

/** Whether a version of a page is the one in force at `now`; for the admin area's list. */
export const isInForce = (history: LegalHistory, version: string, now: Date): boolean =>
  inForceOf(history, now).version === version
