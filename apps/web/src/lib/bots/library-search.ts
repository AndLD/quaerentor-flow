import type { LibrarySource } from '@quaerentor/contracts'

/** The tags of entries, each once, in the order of the alphabet. */
export function tagsOf(sources: readonly LibrarySource[]): string[] {
  const tags = sources.flatMap(({ tags: own }) =>
    own === undefined ? [] : [...own.topics, own.country, own.language, own.content].filter((tag) => tag !== null)
  )
  return [...new Set(tags)].sort((one, other) => one.localeCompare(other))
}

/** Whether an entry has the tag chosen, and every word of the search in its name, its address or its tags. */
export function matchesSearch(source: LibrarySource, search: string, tag: string | null): boolean {
  const tags = tagsOf([source])
  if (tag !== null && !tags.includes(tag)) return false
  const text = [source.name, source.address, ...tags].join(' ').toLowerCase()
  return search
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word))
}
