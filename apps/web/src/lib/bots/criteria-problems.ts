import { type BotConfiguration, botConfigurationSchema } from '@quaerentor/contracts'
import type { z } from 'zod'
import { type CriteriaDraft, sectionField } from './criteria-draft'

/** What can be wrong with a field of the criteria; the page has a text for each. */
export const CRITERIA_PROBLEM = {
  Description: 'description',
  TopicName: 'topicName',
  PartName: 'partName',
  Words: 'words',
  Queries: 'queries',
  TooManyQueries: 'tooManyQueries',
  LongQuery: 'longQuery',
  GroupName: 'groupName',
  Domain: 'domain',
  NoSource: 'noSource'
} as const
export type CriteriaProblemKind = (typeof CRITERIA_PROBLEM)[keyof typeof CRITERIA_PROBLEM]

/** A problem of one field, and the line of the field it is on, when its value is a line. */
export interface CriteriaProblem {
  readonly kind: CriteriaProblemKind
  readonly line?: number
}

/** The problems by the field: `description`, `<topic id>.name`, `sectionField`'s, `<group key>.group`, `blocked`, `sources`. */
export type CriteriaProblems = Readonly<Record<string, CriteriaProblem>>

type Issue = z.core.$ZodIssue
type Found = readonly [field: string, problem: CriteriaProblem]

const onLine = (kind: CriteriaProblemKind, line: PropertyKey | undefined): CriteriaProblem =>
  typeof line === 'number' ? { kind, line: line + 1 } : { kind }

function queriesProblem(issue: Issue, line: PropertyKey | undefined): CriteriaProblem {
  if (line !== undefined) return onLine(CRITERIA_PROBLEM.LongQuery, line)
  return { kind: issue.code === 'too_big' ? CRITERIA_PROBLEM.TooManyQueries : CRITERIA_PROBLEM.Queries }
}

/** The sections in the order of the configuration's `include`, with their topics. */
const placesOf = ({ topics }: CriteriaDraft): { topicId: string; sectionId: string }[] =>
  topics.flatMap(({ id, sections }) => sections.map((section) => ({ topicId: id, sectionId: section.id })))

function topicField([, index, key, partIndex, partKey]: Issue['path'], { topics }: CriteriaDraft): Found | null {
  const topic = topics[Number(index)]
  if (topic === undefined) return null
  if (key === 'name') return [`${topic.id}.name`, { kind: CRITERIA_PROBLEM.TopicName }]
  const part = topic.sections[Number(partIndex)]
  if (key !== 'parts' || partKey !== 'name' || part === undefined) return null
  return [sectionField(topic.id, part.id, 'name'), { kind: CRITERIA_PROBLEM.PartName }]
}

function includeField(issue: Issue, draft: CriteriaDraft): Found | null {
  const [, index, key, line] = issue.path
  const place = placesOf(draft)[Number(index)]
  if (place === undefined) return null
  if (key === 'words') return [sectionField(place.topicId, place.sectionId, key), { kind: CRITERIA_PROBLEM.Words }]
  if (key === 'queries') return [sectionField(place.topicId, place.sectionId, key), queriesProblem(issue, line)]
  return null
}

function groupField([, index, key]: Issue['path'], { groups }: CriteriaDraft): Found | null {
  const group = groups[Number(index)]
  if (group === undefined) return null
  if (key === 'group') return [`${group.key}.group`, { kind: CRITERIA_PROBLEM.GroupName }]
  return [`${group.key}.words`, { kind: CRITERIA_PROBLEM.Words }]
}

/** The field of the editor that an issue of the configuration is about, or nothing for one that the editor does not show. */
function fieldOf(issue: Issue, draft: CriteriaDraft): Found | null {
  const [area, index, line] = issue.path
  if (area === 'description') return ['description', { kind: CRITERIA_PROBLEM.Description }]
  if (area === 'topics') return topicField(issue.path, draft)
  if (area === 'include') return includeField(issue, draft)
  if (area === 'exclude') return groupField(issue.path, draft)
  if (area === 'sources' && index === 'blocked') return ['blocked', onLine(CRITERIA_PROBLEM.Domain, line)]
  return null
}

/** What the contract refuses of the criteria, by the field of the editor it is about (the first problem of each), and a bot with no source on. */
export function criteriaProblemsOf(draft: CriteriaDraft, configuration: BotConfiguration): CriteriaProblems {
  const parsed = botConfigurationSchema.safeParse(configuration)
  const found = (parsed.success ? [] : parsed.error.issues)
    .map((issue) => fieldOf(issue, draft))
    .filter((field) => field !== null)
  const noSource: Found[] = draft.sources.some(({ enabled }) => enabled)
    ? []
    : [['sources', { kind: CRITERIA_PROBLEM.NoSource }]]
  // The first problem of a field wins: the later entries of `fromEntries` would replace it
  return Object.fromEntries([...noSource, ...found].reverse())
}
