/** The states of a news item: taken by a search run, then listed in the run's post or skipped over the news limit. */
export const NewsItemState = {
  Taken: 'taken',
  Listed: 'listed',
  Skipped: 'skipped'
} as const

export type NewsItemState = (typeof NewsItemState)[keyof typeof NewsItemState]
