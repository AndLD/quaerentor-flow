import { type BotConfiguration, type BotLanguage, SOURCE_KIND } from '@quaerentor/contracts'
import { type CriteriaDraft, criteriaDraftOf, type GroupDraft, type TopicDraft, withCriteria } from './criteria-draft'
import { type CriteriaProblems, criteriaProblemsOf } from './criteria-problems'
import { bingNewsSourceOf, googleNewsSourceOf } from './default-sources'

/**
 * The few settings of a bot that change a test post the most (task 21.5): what each topic searches for and keeps, what is left out, the
 * language and the number of items. A topic in parts is left to all the settings.
 */
export interface QuickDraft {
  readonly criteria: CriteriaDraft
  readonly language: BotLanguage
  readonly itemLimit: string
}

/** The group of the words left out that a bot with none gets; one left empty is dropped on save. */
const NEW_GROUP = 'group-new'

export function quickDraftOf(configuration: BotConfiguration, leftOutName: string): QuickDraft {
  const criteria = criteriaDraftOf(configuration)
  const groups: GroupDraft[] =
    criteria.groups.length > 0 ? [...criteria.groups] : [{ key: NEW_GROUP, group: leftOutName, words: '' }]
  return {
    criteria: { ...criteria, groups },
    language: configuration.language,
    itemLimit: String(configuration.itemLimit)
  }
}

/** The topics of the draft that the short form edits. */
export const quickTopicsOf = ({ criteria }: QuickDraft): readonly TopicDraft[] =>
  criteria.topics.filter(({ inParts }) => !inParts)

/** The news of Google and of Bing in the posts' language, where the bot takes them as a new bot does. */
function newsIn(configuration: BotConfiguration, language: BotLanguage): BotConfiguration {
  const google = { before: googleNewsSourceOf(configuration.language), after: googleNewsSourceOf(language) }
  const bing = { before: bingNewsSourceOf(configuration.language), after: bingNewsSourceOf(language) }
  const sources = configuration.sources.sources.map((source) => {
    if (
      source.kind === SOURCE_KIND.GoogleNewsRss &&
      google.before.kind === SOURCE_KIND.GoogleNewsRss &&
      google.after.kind === SOURCE_KIND.GoogleNewsRss &&
      JSON.stringify(source.edition) === JSON.stringify(google.before.edition)
    ) {
      return { ...source, edition: google.after.edition }
    }
    if (
      source.kind === SOURCE_KIND.BingNewsRss &&
      bing.before.kind === SOURCE_KIND.BingNewsRss &&
      bing.after.kind === SOURCE_KIND.BingNewsRss &&
      source.market === bing.before.market
    ) {
      return { ...source, market: bing.after.market }
    }
    return source
  })
  return { ...configuration, sources: { ...configuration.sources, sources } }
}

export interface QuickSave {
  readonly configuration: BotConfiguration
  /** What the contract refuses, by the field of the form; nothing to save while there is any. */
  readonly problems: CriteriaProblems
}

/** The configuration with the draft of the short form; what it does not show stays as it is. */
export function withQuick(configuration: BotConfiguration, draft: QuickDraft): QuickSave {
  const criteria = { ...draft.criteria, groups: draft.criteria.groups.filter(({ words }) => words.trim() !== '') }
  const changed: BotConfiguration = {
    ...newsIn(withCriteria(configuration, criteria), draft.language),
    language: draft.language,
    itemLimit: Number(draft.itemLimit)
  }
  return { configuration: changed, problems: criteriaProblemsOf(criteria, changed) }
}
