import { type BotProposal, botProposalSchema } from '@quaerentor/contracts'
import { linesOf } from '@/lib/forms/lines'

/** The parts of a proposal as the fields of its form hold them: one query or word a line. */
export interface ProposalDraft {
  readonly name: string
  readonly description: string
  readonly lookBackHours: number
  readonly topics: readonly { readonly name: string; readonly queries: string; readonly words: string }[]
  readonly exclude: readonly { readonly group: string; readonly words: string }[]
}

export const draftOf = ({ name, description, lookBackHours, topics, exclude }: BotProposal): ProposalDraft => ({
  name,
  description,
  lookBackHours,
  topics: topics.map((topic) => ({
    name: topic.name,
    queries: topic.queries.join('\n'),
    words: topic.words.join('\n')
  })),
  exclude: exclude.map(({ group, words }) => ({ group, words: words.join('\n') }))
})

/**
 * The proposal that the draft makes of the one it was made from, or the fields the schema refused, as `topics.0.queries`. A group left with no
 * word excludes nothing and is dropped.
 */
export function proposalOfDraft(
  draft: ProposalDraft,
  proposed: BotProposal
): { proposal: BotProposal } | { invalid: readonly string[] } {
  const parsed = botProposalSchema.safeParse({
    ...proposed,
    name: draft.name,
    description: draft.description,
    lookBackHours: draft.lookBackHours,
    topics: draft.topics.map((topic, index) => ({
      icon: proposed.topics[index]?.icon,
      name: topic.name,
      queries: linesOf(topic.queries),
      words: linesOf(topic.words)
    })),
    exclude: draft.exclude
      .map(({ group, words }) => ({ group, words: linesOf(words) }))
      .filter(({ words }) => words.length > 0)
  })
  return parsed.success
    ? { proposal: parsed.data }
    : { invalid: parsed.error.issues.map(({ path }) => path.slice(0, 3).join('.')) }
}
