/** The segments of a path that mark a page listing articles: a tag, a category, an archive, a page of a list (issue I-9). */
const LISTING_SEGMENTS: ReadonlySet<string> = new Set([
  'page',
  'tag',
  'tags',
  'topic',
  'topics',
  'category',
  'categories',
  'rubric',
  'rubrics',
  'archive',
  'archives',
  'author',
  'authors',
  'search'
])

/** The parameters of a query that number the pages of a list. */
const PAGE_PARAMETER = /^(?:page|pagen_\d+)$/i

/** The words a slug needs to name an article rather than a section, when it has no digit. */
const ARTICLE_SLUG_WORDS = 3

/**
 * Whether `link` is the page of a section, a tag or an archive rather than an article (issue I-9): the outlet's home page, a path with a
 * segment that marks a listing, a query that numbers the pages of a list, or a path with no digit (an id or a date) whose last segment is not
 * a slug of at least three words. A link that is not an address is not judged a section.
 */
export function isSectionPage(link: string): boolean {
  let url: URL
  try {
    url = new URL(link)
  } catch {
    return false
  }
  const segments = url.pathname
    .split('/')
    .filter((segment) => segment.length > 0)
    .map((segment) => decodeSegment(segment).toLowerCase())
  const last = segments.at(-1)
  if (last === undefined) {
    return true
  }
  if (segments.some((segment) => LISTING_SEGMENTS.has(segment))) {
    return true
  }
  if ([...url.searchParams.keys()].some((key) => PAGE_PARAMETER.test(key))) {
    return true
  }
  const name = last.replace(/\.[a-z0-9]{2,5}$/, '')
  return (
    !/\d/.test(segments.join('/')) && name.split(/[-_]+/).filter((word) => word.length > 0).length < ARTICLE_SLUG_WORDS
  )
}

function decodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment)
  } catch {
    return segment
  }
}
