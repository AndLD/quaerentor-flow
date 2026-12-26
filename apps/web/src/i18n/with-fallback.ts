/** A tree of texts of which a language wrote some: the rest is the fallback's. */
export type PartialTexts<T> = { [K in keyof T]?: T[K] extends string ? string : PartialTexts<T[K]> }

const isTree = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/**
 * The texts of a language that is still being translated (tasks 26.2 to 26.4) on top of the fallback's: a text it has is its own, every other is
 * the fallback's, so that a page in it never lacks a text. A language whose file holds them all is the same as it was.
 */
export function withFallback<T extends object>(fallback: T, own: PartialTexts<T>): T {
  return merge(fallback, own) as T
}

function merge(fallback: object, own: object): object {
  const merged: Record<string, unknown> = { ...fallback }
  for (const [key, value] of Object.entries(own)) {
    const base = merged[key]
    merged[key] = isTree(base) && isTree(value) ? merge(base, value) : value
  }
  return merged
}
