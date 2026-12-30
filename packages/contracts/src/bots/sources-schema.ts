import { z } from 'zod'
import { SOURCE_KIND } from './configuration-terms.js'
import { blockedSite, domain, id, positiveWhole, refuseRepeats } from './schema-parts.js'

// A bot's sources: 0.1.0's sources file, its rules unchanged. The shared library of sources (11.11) adds its own later.

const nonNegativeWhole = z.number().int('must be a whole number').nonnegative('must not be below 0')

const domains = z
  .array(domain)
  .default([])
  .superRefine((values, context) => {
    refuseRepeats(values, (index) => [index], context, 'domain')
  })

/** What a user may block by hand: a domain, or a whole ending such as `.ru` (I-94). */
export const blockedSiteSchema = blockedSite

const tavilySourceSchema = z.strictObject({
  id,
  kind: z.literal(SOURCE_KIND.Tavily),
  enabled: z.boolean(),
  maxCandidates: positiveWhole,
  searchesPerRun: positiveWhole,
  domains,
  language: z
    .strictObject({
      code: z.string().regex(/^[a-z]{2}$/, 'must be a language code of two lower-case letters, such as uk'),
      strict: z.boolean().default(false)
    })
    .optional()
})

/** Where Google News answers the searches of its RSS feed. */
export const GOOGLE_NEWS_RSS_URL = 'https://news.google.com/rss/search'

const googleNewsRssSourceSchema = z.strictObject({
  id,
  kind: z.literal(SOURCE_KIND.GoogleNewsRss),
  enabled: z.boolean(),
  maxCandidates: positiveWhole,
  searchesPerRun: positiveWhole,
  edition: z.strictObject({
    hl: z.string().regex(/^[a-z]{2}(?:-[A-Z]{2})?$/, 'must be a language such as uk'),
    gl: z.string().regex(/^[A-Z]{2}$/, 'must be a country code of two capital letters, such as UA'),
    ceid: z.string().regex(/^[A-Z]{2}:[a-z]{2}(?:-[A-Z]{2})?$/, 'must be a country and a language such as UA:uk')
  }),
  url: z.url({ protocol: /^https?$/ }).default(GOOGLE_NEWS_RSS_URL),
  requestSpacingMs: nonNegativeWhole.default(2000)
})

/** Where Bing News answers the searches of its RSS feed (28.6): the address asked with `format=rss`, and a market and a query. */
export const BING_NEWS_RSS_URL = 'https://www.bing.com/news/search'

const bingNewsRssSourceSchema = z.strictObject({
  id,
  kind: z.literal(SOURCE_KIND.BingNewsRss),
  enabled: z.boolean(),
  maxCandidates: positiveWhole,
  searchesPerRun: positiveWhole,
  /** The market of Bing (`setmkt`): a language and a country, such as `uk-UA`; it follows the language of the posts. */
  market: z.string().regex(/^[a-z]{2}-[A-Z]{2}$/, 'must be a language and a country such as uk-UA'),
  url: z.url({ protocol: /^https?$/ }).default(BING_NEWS_RSS_URL)
})

const rssSourceSchema = z.strictObject({
  id,
  kind: z.literal(SOURCE_KIND.Rss),
  enabled: z.boolean(),
  maxCandidates: positiveWhole,
  feeds: z
    .array(z.strictObject({ domain, url: z.url({ protocol: /^https?$/ }) }))
    .default([])
    .superRefine((feeds, context) => {
      refuseRepeats(
        feeds.map((feed) => feed.domain),
        (index) => [index],
        context,
        'domain'
      )
    })
})

export const sourceSchema = z.discriminatedUnion('kind', [
  tavilySourceSchema,
  googleNewsRssSourceSchema,
  bingNewsRssSourceSchema,
  rssSourceSchema
])

export const botSourcesSchema = z
  .strictObject({
    sources: z.array(sourceSchema),
    /** Sites that no source of the bot ever uses: a domain, with its subdomains, or a whole ending such as `.ru` (I-94). */
    blocked: z.array(blockedSite).default([]),
    /** Whether the media of Russia are left out of every source of the bot (I-94); off for a bot stored before the option. */
    leaveOutRussia: z.boolean().default(false),
    outlets: z
      .strictObject({
        minKeptRuns: positiveWhole.default(3),
        maxAdded: nonNegativeWhole.default(30),
        findFeeds: z.boolean().default(true),
        /** Whether the bot's runs take new sources by themselves (28.8): on for every bot that exists; the service's own switch wins over it. */
        addByItself: z.boolean().default(true),
        neverAdd: z.array(domain).default([])
      })
      .prefault({})
  })
  .superRefine((file, context) => {
    refuseRepeats(
      file.sources.map((source) => source.id),
      (index) => ['sources', index, 'id'],
      context
    )
  })

export type BotSources = z.infer<typeof botSourcesSchema>
export type Source = z.infer<typeof sourceSchema>

const INSECURE_ADDRESS = /^http:/i

/**
 * The addresses of a bot's feeds that are not HTTPS, which no run reads (I-49): the feeds of its RSS sources and the addresses of Google News and of Bing News.
 * The schema still takes them, so that a bot saved before the rule loads; the API refuses one that a save adds.
 */
export function insecureFeedsOf({ sources }: BotSources): string[] {
  const addresses = sources.flatMap((source) => {
    if (source.kind === SOURCE_KIND.Rss) return source.feeds.map((feed) => feed.url)
    return source.kind === SOURCE_KIND.GoogleNewsRss || source.kind === SOURCE_KIND.BingNewsRss ? [source.url] : []
  })
  return addresses.filter((address) => INSECURE_ADDRESS.test(address))
}
