import {
  type BotLanguage,
  FEED_STATE,
  LIBRARY_VISIBILITY,
  type LibraryKind,
  offeredLanguages,
  STARTER_CANDIDATES_SHOWN,
  STARTER_REFUSAL,
  STARTER_SET_MAX,
  type StarterCandidate,
  type StarterEntry,
  type StarterRefusal,
  type StarterSearch,
  type StarterSet
} from '@quaerentor/contracts'
import { failed, type Result, succeeded } from '@quaerentor/kernel'
import type { Database } from '../database/index.js'

// The starter sets of sources (28.9): for each language of the posts, the entries of the library that a new bot in that language is given. Each set is empty until an
// admin fills it. Only an entry that an admin approved is given, and a feed that stopped answering is left out until it answers again, whatever the set holds.

/** An entry that a new bot is given. */
export interface StarterSource {
  readonly id: string
  readonly kind: LibraryKind
  readonly address: string
  readonly name: string
}

/** The starter set of a language, as a new bot reads it at its making: the entries it is given now, in the set's order. */
export type StarterSetOf = (language: BotLanguage) => Promise<StarterSource[]>

/** The entries that are given: approved by an admin, and a feed that is not marked dead (an entry that is no feed has no state, which `not` would leave out). */
const given = (): { visibility: string; OR: ({ feedState: null } | { feedState: { not: string } })[] } => ({
  visibility: LIBRARY_VISIBILITY.Approved,
  OR: [{ feedState: null }, { feedState: { not: FEED_STATE.Dead } }]
})

/** Why a source cannot be put in a set, beside the reasons of the contract. */
export const STARTER_NOT_FOUND = 'starter_not_found'
type Refusal = StarterRefusal | typeof STARTER_NOT_FOUND

/** The lock that one change of the sets holds, so that two admins at once cannot pass the most a set holds. */
const LOCK = 2809

const lockSets = (transaction: Pick<Database, '$queryRaw'>): Promise<unknown> =>
  transaction.$queryRaw`select pg_advisory_xact_lock(${LOCK})::text`

const ofRow = (entry: {
  id: string
  kind: string
  address: string
  name: string
  visibility: string
  feedState: string | null
}): StarterEntry => ({
  id: entry.id,
  kind: entry.kind as LibraryKind,
  address: entry.address,
  name: entry.name,
  given: entry.visibility === LIBRARY_VISIBILITY.Approved && entry.feedState !== FEED_STATE.Dead
})

/** The starter set of a language as a new bot reads it: read at each use, so a change works from the next new bot. Empty before an admin fills it. */
export const storedStarterSet =
  (database: Database): StarterSetOf =>
  async (language) => {
    const rows = await database.starterSetEntry.findMany({
      where: { language, entry: given() },
      orderBy: { position: 'asc' },
      select: { entry: { select: { id: true, kind: true, address: true, name: true } } }
    })
    return rows.map(({ entry }) => ({
      id: entry.id,
      kind: entry.kind as LibraryKind,
      address: entry.address,
      name: entry.name
    }))
  }

/** The sets of every language that people are offered, each in its order, with what a new bot is given now marked. */
export async function readStarterSets(database: Database): Promise<StarterSet[]> {
  const languages = offeredLanguages()
  const rows = await database.starterSetEntry.findMany({
    where: { language: { in: [...languages] } },
    orderBy: [{ language: 'asc' }, { position: 'asc' }],
    select: {
      language: true,
      entry: { select: { id: true, kind: true, address: true, name: true, visibility: true, feedState: true } }
    }
  })
  return languages.map((language) => ({
    language,
    entries: rows.filter((row) => row.language === language).map(({ entry }) => ofRow(entry))
  }))
}

/** The entries that may be put in a set (approved, and a feed that answers), found by a part of the address or of the name, with the sets each stands in. */
export async function searchStarterSources(
  database: Database,
  { search, kind }: StarterSearch
): Promise<StarterCandidate[]> {
  const words = search?.trim()
  const rows = await database.libraryEntry.findMany({
    where: {
      AND: [
        given(),
        ...(kind === undefined ? [] : [{ kind }]),
        ...(words === undefined || words === ''
          ? []
          : [
              {
                OR: [
                  { address: { contains: words, mode: 'insensitive' as const } },
                  { name: { contains: words, mode: 'insensitive' as const } }
                ]
              }
            ])
      ]
    },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
    take: STARTER_CANDIDATES_SHOWN,
    include: { starterSets: { select: { language: true } } }
  })
  return rows.map((row) => ({
    ...ofRow(row),
    languages: row.starterSets.map(({ language }) => language as BotLanguage).sort()
  }))
}

/**
 * Puts the entries of one language in a new order and takes out those that are left out; it adds none, so an entry the new order names that the set does not hold
 * (another admin took it out meanwhile) refuses the change.
 */
export async function saveStarterOrder(
  database: Database,
  language: BotLanguage,
  order: readonly string[]
): Promise<Result<true, StarterRefusal>> {
  return database.$transaction(async (transaction) => {
    await lockSets(transaction)
    const held = new Set(
      (await transaction.starterSetEntry.findMany({ where: { language }, select: { entryId: true } })).map(
        ({ entryId }) => entryId
      )
    )
    if (new Set(order).size !== order.length || order.some((id) => !held.has(id)))
      return failed(STARTER_REFUSAL.Changed)
    await transaction.starterSetEntry.deleteMany({ where: { language, entryId: { notIn: [...order] } } })
    for (const [position, entryId] of order.entries()) {
      await transaction.starterSetEntry.update({
        where: { language_entryId: { language, entryId } },
        data: { position }
      })
    }
    return succeeded(true)
  })
}

/**
 * Sets the languages whose sets one source stands in: it joins the end of each set it is new to, and leaves the sets of the other languages. A source that is
 * not given now (not approved, or a feed that does not answer) can join no set, and one that stays in a set it is in already is not asked again.
 */
export async function saveStarterSource(
  database: Database,
  entryId: string,
  languages: readonly BotLanguage[],
  at: Date
): Promise<Result<true, Refusal>> {
  return database.$transaction(async (transaction) => {
    await lockSets(transaction)
    const entry = await transaction.libraryEntry.findUnique({
      where: { id: entryId },
      select: { id: true, visibility: true, feedState: true, starterSets: { select: { language: true } } }
    })
    if (entry === null || entry.visibility === LIBRARY_VISIBILITY.Private) return failed(STARTER_NOT_FOUND)
    const stands = new Set(entry.starterSets.map(({ language }) => language))
    const joining = languages.filter((language) => !stands.has(language))
    if (joining.length > 0 && !ofRow({ ...entry, kind: '', address: '', name: '' }).given) {
      return failed(STARTER_REFUSAL.NotGiven)
    }
    // Every set it joins is read before anything is written, so that a refusal leaves the sets as they were
    const places = new Map<BotLanguage, number>()
    for (const language of joining) {
      const held = await transaction.starterSetEntry.aggregate({
        where: { language },
        _count: { _all: true },
        _max: { position: true }
      })
      if (held._count._all >= STARTER_SET_MAX) return failed(STARTER_REFUSAL.Full)
      places.set(language, (held._max.position ?? -1) + 1)
    }
    await transaction.starterSetEntry.deleteMany({ where: { entryId, language: { notIn: [...languages] } } })
    for (const [language, position] of places) {
      await transaction.starterSetEntry.create({ data: { language, entryId, position, addedAt: at } })
    }
    return succeeded(true)
  })
}
