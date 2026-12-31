import { z } from 'zod'
import { LIBRARY_KIND } from '../library/library.js'
import { BOT_LANGUAGE } from '../bots/configuration-terms.js'
import { offeredLanguageSchema } from '../bots/languages.js'
import { LONGEST_LIBRARY_SEARCH } from './library.js'

// The starter sets of sources (28.9): for each language of the posts, the sources of the library that a new bot in that language is given with its search services.
// Every set is empty until an admin fills it, so that a new bot starts as before; no bot that exists is changed when a set changes.

/** The most sources one set holds. */
export const STARTER_SET_MAX = 20

/** How many candidates a search of the sources to add gives. */
export const STARTER_CANDIDATES_SHOWN = 20

/** A language that a request names: one that is offered. An answer reads every language the code knows. */
const language = offeredLanguageSchema
const knownLanguage = z.enum(BOT_LANGUAGE)

/** A source in a set, as the admin sees it: whether a new bot is given it now (`given`), or it was rejected, or stopped answering, and is left out. */
export const starterEntrySchema = z.strictObject({
  id: z.uuid(),
  kind: z.enum(LIBRARY_KIND),
  address: z.string(),
  name: z.string(),
  /** Approved by an admin and, for a feed, answering: only such an entry is given to a new bot. */
  given: z.boolean()
})

/** The set of one language, in the order its sources are given. */
export const starterSetSchema = z.strictObject({
  language: knownLanguage,
  entries: z.array(starterEntrySchema)
})

/** The sets of every language, the most one holds, and the languages. */
export const starterSetsSchema = z.strictObject({
  max: z.number().int().positive(),
  sets: z.array(starterSetSchema)
})

/** The entries of one language in a new order: those left out are taken out; none is added by it. */
export const starterOrderSchema = z.strictObject({
  entries: z.array(z.uuid()).max(STARTER_SET_MAX)
})

/** The languages whose sets one source stands in (none takes it out of every set); it joins the end of each set it is new to. */
export const starterLanguagesSchema = z.strictObject({
  languages: z
    .array(language)
    .max(Object.values(BOT_LANGUAGE).length)
    .refine((languages) => new Set(languages).size === languages.length, { error: 'Each language once' })
})

/** A search of the sources that may be added: part of the address or of the name, and the kind. */
export const starterSearchSchema = z.strictObject({
  search: z.string().trim().max(LONGEST_LIBRARY_SEARCH).optional(),
  kind: z.enum(LIBRARY_KIND).optional()
})

/** A source that may be added, with the languages whose sets it stands in now. */
export const starterCandidateSchema = starterEntrySchema.extend({ languages: z.array(knownLanguage) })

export const starterCandidatesSchema = z.strictObject({ candidates: z.array(starterCandidateSchema) })

/** The reasons a change of a set is refused. */
export const STARTER_REFUSAL = {
  /** A source that is not approved, or a feed that does not answer, or one that is not there. */
  NotGiven: 'starter_not_given',
  /** A set would hold more than the most. */
  Full: 'starter_full',
  /** The set changed meanwhile: an entry the new order names is not in it. */
  Changed: 'starter_changed'
} as const
export type StarterRefusal = (typeof STARTER_REFUSAL)[keyof typeof STARTER_REFUSAL]

export type StarterEntry = z.infer<typeof starterEntrySchema>
export type StarterSet = z.infer<typeof starterSetSchema>
export type StarterSets = z.infer<typeof starterSetsSchema>
export type StarterOrder = z.infer<typeof starterOrderSchema>
export type StarterLanguages = z.infer<typeof starterLanguagesSchema>
export type StarterSearch = z.infer<typeof starterSearchSchema>
export type StarterCandidate = z.infer<typeof starterCandidateSchema>
export type StarterCandidates = z.infer<typeof starterCandidatesSchema>
