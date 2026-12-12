import { z } from 'zod'
import { SOURCE_KIND } from './configuration-terms.js'
import { domain, id, positiveWhole, refuseRepeats } from './schema-parts.js'

// A bot's sources: 0.1.0's sources file, its rules unchanged. The shared library of sources (11.11) adds its own later.

const nonNegativeWhole = z.number().int('must be a whole number').nonnegative('must not be below 0')

const domains = z
  .array(domain)
  .default([])
  .superRefine((values, context) => {
    refuseRepeats(values, (index) => [index], context, 'domain')
  })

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
  rssSourceSchema
])

export const botSourcesSchema = z
  .strictObject({
    sources: z.array(sourceSchema),
    blocked: z.array(domain).default([]),
    outlets: z
      .strictObject({
        minKeptRuns: positiveWhole.default(3),
        maxAdded: nonNegativeWhole.default(30),
        findFeeds: z.boolean().default(true),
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
