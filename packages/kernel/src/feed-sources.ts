/** What a new source of feeds may give a run: the first run of the bot's Google News source (the bot's own, the one a run makes of the found feeds, I-239, and the one a new bot's starter set makes, 28.9). */
export const FEED_SOURCE_CANDIDATES = 30

/** The id of a source of feeds that no source of the bot has (`rss`, then `rss-2`...); the page of a run names the source by it. */
export function freeFeedSourceId(taken: Iterable<string>): string {
  const ids = new Set(taken)
  let id = 'rss'
  for (let n = 2; ids.has(id); n += 1) id = `rss-${String(n)}`
  return id
}
