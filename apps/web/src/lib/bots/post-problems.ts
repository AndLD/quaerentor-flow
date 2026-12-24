import {
  type BotConfiguration,
  botConfigurationSchema,
  placeholdersOf,
  PROMPT_PLACEHOLDERS
} from '@quaerentor/contracts'
import type { PostDraft, TemplateDraft, TemplateLineName } from './post-draft'

/** What can be wrong with a field of a template; the page has a text for each. */
export const POST_PROBLEM = {
  Empty: 'empty',
  Placeholder: 'placeholder',
  Prompt: 'prompt',
  PromptPlaceholder: 'promptPlaceholder',
  OnePrompt: 'onePrompt',
  Fallback: 'fallback',
  MaxLength: 'maxLength',
  Linked: 'linked',
  MediaUrl: 'mediaUrl',
  ItemLimit: 'itemLimit'
} as const
export type PostProblemKind = (typeof POST_PROBLEM)[keyof typeof POST_PROBLEM]

/** The problems by the field: `ITEM_LIMIT_FIELD`, or `templateField` of the destination and the place in its template. */
export type PostProblems = Readonly<Record<string, PostProblemKind>>

export const ITEM_LIMIT_FIELD = 'itemLimit'

/** The field of a topic's own limit among the problems. */
export const topicLimitField = (topicId: string): string => `${topicId}.itemLimit`

/** The field of a template's line among the problems; a line of the footer is named by its key. */
export const templateField = (destinationId: string, line: string, field: string): string =>
  `${destinationId}/${line}.${field}`

const PROBLEM_OF_FIELD: Readonly<Record<string, PostProblemKind>> = {
  fallback: POST_PROBLEM.Fallback,
  maxLength: POST_PROBLEM.MaxLength,
  linked: POST_PROBLEM.Linked,
  url: POST_PROBLEM.MediaUrl
}

/** The names of the placeholders that a list does not allow. */
const others = (text: string, allowed: readonly string[]): string[] =>
  placeholdersOf(text).filter((name) => !allowed.includes(name))

function promptProblem(prompt: string): PostProblemKind {
  if (prompt.trim() === '') return POST_PROBLEM.Prompt
  return others(prompt, PROMPT_PLACEHOLDERS).length > 0 ? POST_PROBLEM.PromptPlaceholder : POST_PROBLEM.OnePrompt
}

/** A problem of a text: there is none, or it holds what its line does not allow. */
const textProblem = (text: string): PostProblemKind =>
  text.trim() === '' ? POST_PROBLEM.Empty : POST_PROBLEM.Placeholder

/** The line and the field of a template that an issue is about, with what is wrong. */
function problemOf(
  [name, ...rest]: readonly PropertyKey[],
  template: TemplateDraft
): readonly [line: string, field: string, kind: PostProblemKind] | null {
  const inFooter = name === 'footer'
  const footerLine = inFooter ? template.footer[Number(rest[0])] : undefined
  const field = String(inFooter ? rest[1] : rest[0])
  const line = footerLine?.key ?? String(name)
  if (field === 'prompt') return [line, field, promptProblem(footerLine?.prompt ?? '')]
  if (field === 'text') {
    return [line, field, textProblem((footerLine ?? template[name as TemplateLineName | 'item']).text)]
  }
  const kind = PROBLEM_OF_FIELD[field]
  return kind === undefined ? null : [line, field, kind]
}

/** What the contract refuses of the templates, by the field of the editor it is about (the first problem of each). */
export function postProblemsOf(draft: PostDraft, configuration: BotConfiguration): PostProblems {
  const parsed = botConfigurationSchema.safeParse(configuration)
  const found = (parsed.success ? [] : parsed.error.issues).flatMap(({ path: [area, index, part, ...place] }) => {
    if (area === 'itemLimit') return [[ITEM_LIMIT_FIELD, POST_PROBLEM.ItemLimit] as const]
    const topic = area === 'topics' && part === 'itemLimit' ? draft.topics[Number(index)] : undefined
    if (topic !== undefined) return [[topicLimitField(topic.id), POST_PROBLEM.ItemLimit] as const]
    const destination = area === 'destinations' && part === 'template' ? draft.destinations[Number(index)] : undefined
    const problem = destination === undefined ? null : problemOf(place, destination.template)
    return destination === undefined || problem === null
      ? []
      : [[templateField(destination.id, problem[0], problem[1]), problem[2]] as const]
  })
  return Object.fromEntries(found.reverse())
}
