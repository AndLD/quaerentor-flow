import { type Bot, type BotConfiguration, botConfigurationSchema } from '@quaerentor/contracts'

export const BOT_ID = '00000000-0000-4000-8000-0000000000b1'

/** A configuration with each shape the editors meet: a plain topic, a topic in parts, a topic with a fixed item, two sources, an excluding group. */
export const richConfiguration: BotConfiguration = botConfigurationSchema.parse({
  description: 'News of Ukraine',
  language: 'uk',
  timeZone: 'Europe/Kyiv',
  topics: [
    { id: 'energy', name: 'Energy', icon: '⚡' },
    {
      id: 'local',
      name: 'Local',
      note: 'big cities',
      parts: [
        { id: 'cities', name: 'Cities' },
        { id: 'changes', name: 'Changes' }
      ]
    },
    {
      id: 'economy',
      name: 'Economy',
      fixedItems: [
        {
          kind: 'search',
          id: 'rates',
          position: 1,
          emoji: '💵',
          text: 'Rate {rate}',
          subject: ['the rate'],
          query: 'rate of the bank',
          sources: ['google-news'],
          description: 'the rate of the bank today',
          fields: [{ name: 'rate', type: 'number', description: 'the rate' }]
        }
      ]
    }
  ],
  include: [
    { topicId: 'energy', words: ['light', 'power grid'], queries: ['energy Ukraine', 'power cuts'] },
    { topicId: 'local', partId: 'cities', words: ['Kyiv'], queries: ['Kyiv council'] },
    { topicId: 'local', partId: 'changes', words: ['fares'], queries: ['fares of transport'] },
    { topicId: 'economy', words: ['bank'], queries: ['economy Ukraine'] }
  ],
  exclude: [{ group: 'Front', words: ['assault', 'losses'] }],
  sources: {
    sources: [
      {
        id: 'google-news',
        kind: 'google-news-rss',
        enabled: true,
        maxCandidates: 30,
        searchesPerRun: 1,
        edition: { hl: 'uk', gl: 'UA', ceid: 'UA:uk' }
      },
      {
        id: 'rss',
        kind: 'rss',
        enabled: false,
        maxCandidates: 240,
        feeds: [{ domain: 'example.com', url: 'https://example.com/rss' }]
      }
    ],
    blocked: ['spam.example']
  },
  schedule: { times: ['07:00', '16:00'] },
  retention: { enabled: true, days: 14 },
  destinations: [
    {
      id: 'main',
      network: 'telegram',
      channel: '@news_channel',
      template: {
        header: { text: 'News of {date}', style: 'bold', upperCase: true },
        subheader: { text: '{weekday}', style: 'italic' },
        topic: { text: '{icon} {name}', style: 'bold' },
        topicPart: { text: '{name}', style: 'underline' },
        item: { text: '{emoji} {title} · {source}', style: 'plain', linked: 'source', emoji: '▪️' },
        footer: [
          {
            text: '💬 {generated}',
            style: 'spoiler',
            prompt: 'Kind words for the {partOfDay}',
            fallback: 'Take care',
            maxLength: 150
          },
          { text: '#news', style: 'plain' }
        ],
        media: { kind: 'photo', url: 'https://example.com/a.jpg' }
      }
    },
    {
      id: 'second',
      network: 'telegram',
      channel: '@second_channel',
      template: {
        header: { text: 'Second', style: 'plain' },
        topic: { text: '{name}', style: 'plain' },
        topicPart: { text: '{name}', style: 'plain' },
        item: { text: '{title}', style: 'plain' }
      }
    }
  ]
})

export const richBot: Bot = {
  id: BOT_ID,
  name: 'News',
  state: 'active',
  version: 3,
  updatedAt: '2026-12-12T10:00:00.000Z',
  createdAt: '2026-12-12T10:00:00.000Z',
  configuration: richConfiguration,
  tokens: []
}
