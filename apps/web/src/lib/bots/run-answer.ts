import type { RunDetail } from '@quaerentor/contracts'

/**
 * A run's answer as an older API may send it: the web and the API are replaced one after the other, so for some seconds a new web may
 * ask an old API that has not the list a release added (I-248). Each list may be missing, and `problems` with them.
 */
export type RunAnswer = {
  [Key in keyof RunDetail]?: Key extends 'problems'
    ? Partial<RunDetail['problems']>
    : Key extends 'topics'
      ? Array<Partial<RunDetail['topics'][number]>>
      : Key extends 'posts'
        ? Array<Partial<RunDetail['posts'][number]>>
        : RunDetail[Key]
}

/**
 * The run's answer with every list that it lacks read as empty, in this one place: the page of a run, the admin's too, then show what the
 * answer holds and leave out the line of what it does not, in place of failing whole. An answer that holds everything comes out equal.
 */
export function runDetailOf(answer: RunAnswer & Pick<RunDetail, 'run'>): RunDetail {
  const { problems = {}, topics = [], kept = [], posts = [] } = answer
  return {
    ...answer,
    topics: topics.map((topic) => ({
      ...topic,
      byGroup: topic.byGroup ?? [],
      bySource: topic.bySource ?? []
    })) as RunDetail['topics'],
    kept,
    posts: posts.map((post) => ({ ...post, messages: post.messages ?? [] })) as RunDetail['posts'],
    problems: {
      ...problems,
      failedSources: problems.failedSources ?? [],
      searchesLeftOut: problems.searchesLeftOut ?? [],
      leftOutItems: problems.leftOutItems ?? [],
      footerFallbacks: problems.footerFallbacks ?? [],
      channelsLeftOut: problems.channelsLeftOut ?? []
    }
  }
}
