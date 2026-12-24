import {
  type BotConfiguration,
  type BotLanguage,
  type Source,
  SOURCE_KIND,
  type SourceKind
} from '@quaerentor/contracts'
import { linesOf, textOfLines } from '@/lib/forms/lines'
import { SEARCH_SERVICES } from './default-sources'
import { blockedSiteOf } from './leave-out-russia'
import { newIdOf } from './new-id'

// What the editor of the search criteria holds while its user types, and how it maps to the bot's configuration and back. Words, queries and
// domains are texts of one value per line.

/** The words and the queries of a topic, or of one of its parts. */
export interface SectionDraft {
  /** The part's id; a topic with no parts has one section, whose id is the topic's. */
  readonly id: string
  readonly name: string
  readonly words: string
  readonly queries: string
}

export interface TopicDraft {
  readonly id: string
  readonly name: string
  /** Whether the post shows the topic in parts, each with a name, words and queries of its own. */
  readonly inParts: boolean
  /** A topic with fixed items has no parts (the contract's rule). */
  readonly hasFixedItems: boolean
  readonly sections: readonly SectionDraft[]
}

export interface GroupDraft {
  /** Tells the groups apart on the page; the configuration has no id of a group. */
  readonly key: string
  readonly group: string
  readonly words: string
}

export interface SourceDraft {
  readonly id: string
  readonly kind: SourceKind
  readonly enabled: boolean
}

export interface CriteriaDraft {
  readonly description: string
  readonly topics: readonly TopicDraft[]
  readonly groups: readonly GroupDraft[]
  readonly sources: readonly SourceDraft[]
  readonly blocked: string
}

/** The candidates a run takes for each query of a source, and the most of all its queries: what the owner's bot uses. */
const CANDIDATES_PER_QUERY = 20
const MAX_CANDIDATES = 240

type Topic = BotConfiguration['topics'][number]

function sectionsOf({ id, parts }: Topic, include: BotConfiguration['include']): SectionDraft[] {
  const sectionOf = (partId: string | undefined, name: string): SectionDraft => {
    const found = include.find((entry) => entry.topicId === id && entry.partId === partId)
    return {
      id: partId ?? id,
      name,
      words: textOfLines(found?.words ?? []),
      queries: textOfLines(found?.queries ?? [])
    }
  }
  return parts.length === 0 ? [sectionOf(undefined, '')] : parts.map((part) => sectionOf(part.id, part.name))
}

/** The bot's sources, then the search services it does not have yet, switched off. */
function sourcesOf(sources: readonly Source[], language: BotLanguage): SourceDraft[] {
  const missing = Object.values(SEARCH_SERVICES)
    .map((sourceOf) => sourceOf(language))
    .filter(({ kind }) => !sources.some((source) => source.kind === kind))
    .map(({ id, kind }) => ({ id, kind, enabled: false }))
  return [...sources.map(({ id, kind, enabled }) => ({ id, kind, enabled })), ...missing]
}

/** What the editor shows of a bot's configuration. */
export function criteriaDraftOf(configuration: BotConfiguration): CriteriaDraft {
  const { description, language, topics, include, exclude, sources } = configuration
  return {
    description,
    topics: topics.map((topic) => ({
      id: topic.id,
      name: topic.name,
      inParts: topic.parts.length > 0,
      hasFixedItems: topic.fixedItems.length > 0,
      sections: sectionsOf(topic, include)
    })),
    groups: exclude.map(({ group, words }, index) => ({
      key: `group-${String(index)}`,
      group,
      words: textOfLines(words)
    })),
    sources: sourcesOf(sources.sources, language),
    blocked: textOfLines(sources.blocked)
  }
}

/** How many searches a run makes of each source: one per query. */
export function searchesOf({ topics }: CriteriaDraft): number {
  return topics.flatMap(({ sections }) => sections).reduce((sum, { queries }) => sum + linesOf(queries).length, 0)
}

/**
 * A source as it is saved. A run whose queries are more than a source's budget of searches fails, so the budget grows with the queries, and
 * the candidates with it, so that each query keeps a fair share; neither ever goes down.
 */
function withBudgetOf(source: Source, searches: number): Source {
  const maxCandidates = Math.max(source.maxCandidates, Math.min(MAX_CANDIDATES, searches * CANDIDATES_PER_QUERY))
  return source.kind === SOURCE_KIND.Rss
    ? { ...source, maxCandidates }
    : { ...source, maxCandidates, searchesPerRun: Math.max(source.searchesPerRun, searches) }
}

function savedSourcesOf(configuration: BotConfiguration, draft: CriteriaDraft): Source[] {
  const saved = draft.sources.flatMap(({ id, kind, enabled }): Source[] => {
    const own = configuration.sources.sources.find((source) => source.id === id)
    if (own !== undefined) return [{ ...own, enabled }]
    return enabled && kind !== SOURCE_KIND.Rss ? [SEARCH_SERVICES[kind](configuration.language)] : []
  })
  return saved.map((source) => withBudgetOf(source, searchesOf(draft)))
}

/** The configuration with the criteria of the editor; what the editor does not show stays as it is. */
export function withCriteria(configuration: BotConfiguration, draft: CriteriaDraft): BotConfiguration {
  return {
    ...configuration,
    description: draft.description.trim(),
    topics: draft.topics.map(({ id, name, inParts, sections }) => ({
      ...(configuration.topics.find((topic) => topic.id === id) ?? { fixedItems: [] }),
      id,
      name: name.trim(),
      parts: inParts ? sections.map((section) => ({ id: section.id, name: section.name.trim() })) : []
    })),
    include: draft.topics.flatMap(({ id, inParts, sections }) =>
      sections.map((section) => ({
        topicId: id,
        ...(inParts && { partId: section.id }),
        words: linesOf(section.words),
        queries: linesOf(section.queries)
      }))
    ),
    exclude: draft.groups.map(({ group, words }) => ({ group: group.trim(), words: linesOf(words) })),
    sources: {
      ...configuration.sources,
      sources: savedSourcesOf(configuration, draft),
      blocked: linesOf(draft.blocked).map(blockedSiteOf)
    }
  }
}

/** The field of a section (`words`, say) among the problems: parts of two topics may have the same id. */
export const sectionField = (topicId: string, sectionId: string, field: 'name' | 'words' | 'queries'): string =>
  `${topicId}/${sectionId}.${field}`

const emptySection = (id: string): SectionDraft => ({ id, name: '', words: '', queries: '' })

export function newTopicDraft(): TopicDraft {
  const id = newIdOf('topic')
  return { id, name: '', inParts: false, hasFixedItems: false, sections: [emptySection(id)] }
}

export function newGroupDraft(): GroupDraft {
  return { key: newIdOf('group'), group: '', words: '' }
}

/** The topic with one more part; the words and queries of a topic that had none become its first part's. */
export function withNewPart(topic: TopicDraft): TopicDraft {
  const sections = topic.inParts
    ? topic.sections
    : topic.sections.map((section) => ({ ...section, id: newIdOf('part') }))
  return { ...topic, inParts: true, sections: [...sections, emptySection(newIdOf('part'))] }
}

/** The topic without one of its parts; the last one left is the topic's own words and queries again. */
export function withoutPart(topic: TopicDraft, partId: string): TopicDraft {
  const sections = topic.sections.filter(({ id }) => id !== partId)
  return sections.length > 1
    ? { ...topic, sections }
    : { ...topic, inParts: false, sections: sections.map((section) => ({ ...section, id: topic.id, name: '' })) }
}
