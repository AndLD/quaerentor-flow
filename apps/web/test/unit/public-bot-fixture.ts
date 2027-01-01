import type { PublicBot, PublicRun } from '@quaerentor/contracts'

/** The id of the bot of the fixture, and of a user who likes it. */
export const PUBLIC_BOT_ID = '00000000-0000-4000-8000-0000000000b1'

/** A public bot with a few likes, as the API answers it. */
export const publicBot = (change: Partial<PublicBot> = {}): PublicBot => ({
  id: PUBLIC_BOT_ID,
  name: 'Kyiv news',
  tags: ['news'],
  description: 'Daily news of the city.',
  language: 'uk',
  image: null,
  coverImage: null,
  coverColor: 'teal',
  publishedAt: '2026-12-20T00:00:00.000Z',
  lastRunAt: '2026-12-23T00:00:00.000Z',
  author: { name: 'Ann Smith', avatar: null },
  likes: 3,
  promoted: false,
  channels: [],
  settings: {
    gathers: 'News of Kyiv',
    topics: [],
    include: [],
    exclude: [],
    languageNotes: [],
    schedule: { times: ['07:00'], timeZone: 'Europe/Kyiv' },
    lookBackHours: 24,
    itemLimit: 30,
    retention: { enabled: false, days: 14 },
    templates: [],
    searchSources: {
      sources: [],
      blocked: [],
      leaveOutRussia: false,
      outlets: { minKeptRuns: 3, maxAdded: 30, findFeeds: true, addByItself: true, neverAdd: [] }
    },
    secrets: [],
    sources: []
  },
  ...change
})

/** One run that published a post. */
export const publicRuns: PublicRun[] = [
  { day: '2026-12-23T00:00:00.000Z', found: 12, taken: 4, post: ['Prices'], earlier: false }
]
