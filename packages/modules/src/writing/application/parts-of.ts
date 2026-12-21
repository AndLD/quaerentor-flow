/** The entries in order, in parts of at most `size`: what one request to the model holds of a long post. */
export function partsOf<Entry>(entries: readonly Entry[], size: number): Entry[][] {
  return Array.from({ length: Math.ceil(entries.length / size) }, (_none, index) =>
    entries.slice(index * size, (index + 1) * size)
  )
}
