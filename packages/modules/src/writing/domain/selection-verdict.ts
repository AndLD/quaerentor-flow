/** What the selection decides about a candidate (design record 0001). */
export const SelectionVerdict = {
  /** In scope, about a topic to include and not about an excluding topic: the run takes it. */
  Keep: 'keep',
  /** About an excluding topic, even when it matches a topic to include. */
  Excluded: 'excluded',
  /** Outside the scope (not about Ukraine, nor international news that concerns it), or about none of the topics to include. */
  OutOfScope: 'out_of_scope'
} as const

export type SelectionVerdict = (typeof SelectionVerdict)[keyof typeof SelectionVerdict]

export const SELECTION_VERDICTS: readonly [SelectionVerdict, ...SelectionVerdict[]] = [
  SelectionVerdict.Keep,
  SelectionVerdict.Excluded,
  SelectionVerdict.OutOfScope
]
