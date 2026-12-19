import { z } from 'zod'

import type { ItemCandidate } from '@quaerentor/kernel'
import type { SearchCriteria } from '../../../src/writing/domain/search-criteria.js'
import { SelectionVerdict } from '../../../src/writing/domain/selection-verdict.js'
import { readFixture } from '../search/stubs/replay-stub.js'
import { ownerConfiguration } from '../owner-configuration.js'

const labelSchema = z.discriminatedUnion('verdict', [
  z.object({ verdict: z.literal(SelectionVerdict.Keep), topicId: z.string(), partId: z.string().optional() }),
  z.object({ verdict: z.literal(SelectionVerdict.Excluded), group: z.string() }),
  z.object({ verdict: z.literal(SelectionVerdict.OutOfScope) })
])

const fixtureSchema = z.object({
  candidates: z.array(
    z.object({
      label: labelSchema,
      title: z.string(),
      link: z.string(),
      source: z.string(),
      summary: z.string(),
      publishedAt: z.iso.datetime().transform((text) => new Date(text))
    })
  )
})

/** The verdict a reader expects for a candidate of the labelled fixture. */
export type SelectionLabel = z.infer<typeof labelSchema>

export interface LabelledCandidate {
  readonly label: SelectionLabel
  readonly candidate: ItemCandidate
}

/** The candidates of the labelled fixture of the selection (task 3.4), each with its expected verdict. */
export function labelledCandidates(): readonly LabelledCandidate[] {
  return fixtureSchema
    .parse(readFixture('selection/labelled-candidates.json'))
    .candidates.map(({ label, ...candidate }) => ({ label, candidate: { ...candidate, foundBy: ['tavily'] } }))
}

/** The answer a model that agrees with every label gives, with the importance `importance` for each kept candidate. */
export function labelledAnswer(labelled: readonly LabelledCandidate[], importance = 4): unknown {
  return {
    items: labelled.map(({ label }, index) => ({
      ref: `c${String(index + 1)}`,
      verdict: label.verdict,
      topicId: label.verdict === SelectionVerdict.Keep ? label.topicId : null,
      partId: label.verdict === SelectionVerdict.Keep ? (label.partId ?? null) : null,
      importance: label.verdict === SelectionVerdict.Keep ? importance : null,
      excludedGroup: label.verdict === SelectionVerdict.Excluded ? label.group : null
    }))
  }
}

/** The search criteria of the owner's file, which the labels follow. */
export function ownerCriteria(): SearchCriteria {
  const { description, include, exclude } = ownerConfiguration
  return { scope: description, include, exclude }
}
