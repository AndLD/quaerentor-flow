/** The states of an item: taken by a search run, then listed in the run's post or skipped over the item limit. */
export const ItemState = {
  Taken: 'taken',
  Listed: 'listed',
  Skipped: 'skipped'
} as const

export type ItemState = (typeof ItemState)[keyof typeof ItemState]
