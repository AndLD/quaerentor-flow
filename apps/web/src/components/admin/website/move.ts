/** The list with the entry at an index moved one place up (-1) or down (1); the list itself when it cannot move. */
export function moved<T>(list: readonly T[], index: number, by: -1 | 1): readonly T[] {
  const target = index + by
  const entry = list[index]
  const other = list[target]
  if (entry === undefined || other === undefined) return list
  return list.map((each, at) => (at === index ? other : at === target ? entry : each))
}
