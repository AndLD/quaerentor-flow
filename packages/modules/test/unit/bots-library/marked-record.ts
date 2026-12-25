import { type BotConfiguration, COVER_COLOR } from '@quaerentor/contracts'
import type { PublicBotRecord } from '../../../src/bots-library/application/public-view.js'
import { liveContentOf } from '../../../src/bots-library/application/snapshot-content.js'
import { ownerConfiguration } from '../../support/owner-configuration.js'

// A bot whose every value is marked by the place it stands in, and the list of the places that the public may be shown (task 25.1): the tests of the
// public view and of the copy of a public bot (task 25.6) read what comes out of them by these marks.

const MARK = /MARK<<([^>]+)>>/g
const NUMBER_MARK = 7_000_000

/** A copy of the value in which every string says where it stands, and every number is one of its own. */
function marked(value: unknown, path: string, numbers: Map<number, string>): unknown {
  if (typeof value === 'string') return `MARK<<${path}>>`
  if (typeof value === 'number') {
    const mark = NUMBER_MARK + numbers.size
    numbers.set(mark, path)
    return mark
  }
  if (Array.isArray(value)) return value.map((each, index) => marked(each, `${path}.${String(index)}`, numbers))
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.entries(value).map(([key, each]) => [key, marked(each, `${path}.${key}`, numbers)])
    )
  }
  return value
}

/** The configuration of the owner's bot with every kind of field that a bot may have: a note, a part, a media, tags. */
export function fullConfiguration(): Record<string, unknown> {
  const base = structuredClone(ownerConfiguration) as unknown as Record<string, unknown>
  const topics = base['topics'] as Record<string, unknown>[]
  topics[1] = { ...topics[1], note: 'a note', itemLimit: 5, parts: [{ id: 'part', name: 'a part' }] }
  const destination = (base['destinations'] as { template: Record<string, unknown> }[])[0]
  if (destination === undefined) throw new Error('the fixture has a destination')
  destination.template['media'] = { kind: 'photo', url: 'https://media.example/photo.jpg?key=a' }
  base['tags'] = ['news', 'ukraine']
  return base
}

const normalized = (path: string): string => path.replace(/\.\d+(?=\.|$)/g, '.*')

/** Every place of the stored data whose marked value is in the public view. */
export function shown(view: unknown, numbers: ReadonlyMap<number, string>): string[] {
  const text = JSON.stringify(view)
  const found = new Set([...text.matchAll(MARK)].map((match) => normalized(String(match[1]))))
  for (const [mark, path] of numbers) {
    if (new RegExp(`[:,\\[]${String(mark)}[,}\\]]`).test(text)) found.add(normalized(path))
  }
  return [...found].sort()
}

const TEMPLATE_LINES = ['header', 'subheader', 'summary', 'topic', 'topicNote', 'topicPart'] as const
const TEMPLATE = 'configuration.destinations.*.template'

/**
 * Everything that may be shown of a bot, as the places of the stored data it comes from: the list that the task names (the name, the tags,
 * the description, the language, what the bot gathers with its topics, words and queries, its schedule, its templates and the sources that
 * are not private), and nothing else. A field added to the settings later is not here, and this test fails if the view shows it.
 */
export const ALLOWED = [
  'bot.name',
  'profile.description',
  'profile.imageKey',
  'profile.coverImageKey',
  'configuration.tags.*',
  'configuration.description',
  'configuration.language',
  'configuration.timeZone',
  'configuration.schedule.times.*',
  'configuration.topics.*.id',
  'configuration.topics.*.name',
  'configuration.topics.*.icon',
  'configuration.topics.*.note',
  'configuration.topics.*.parts.*.id',
  'configuration.topics.*.parts.*.name',
  'configuration.include.*.topicId',
  'configuration.include.*.partId',
  'configuration.include.*.words.*',
  'configuration.include.*.queries.*',
  ...TEMPLATE_LINES.flatMap((line) => [`${TEMPLATE}.${line}.text`, `${TEMPLATE}.${line}.style`]),
  ...['text', 'style', 'linked', 'emoji'].map((field) => `${TEMPLATE}.item.${field}`),
  ...['text', 'style', 'prompt', 'fallback', 'maxLength'].map((field) => `${TEMPLATE}.footer.*.${field}`),
  `${TEMPLATE}.media.kind`,
  'sources.*.kind',
  'sources.*.address',
  'sources.*.name'
]
export const AUTHOR = ['author.avatarKey', 'author.name']

export function recordOf(
  anonymous: boolean,
  configuration: Record<string, unknown> = fullConfiguration()
): { record: PublicBotRecord; numbers: Map<number, string>; configuration: BotConfiguration } {
  const numbers = new Map<number, string>()
  const place = (name: string): string => `MARK<<${name}>>`
  const markedConfiguration = marked(configuration, 'configuration', numbers) as BotConfiguration
  const record = {
    id: '00000000-0000-4000-8000-000000000001',
    content: liveContentOf({
      name: place('bot.name'),
      configuration: markedConfiguration,
      description: place('profile.description'),
      imageKey: place('profile.imageKey'),
      coverImageKey: place('profile.coverImageKey'),
      coverColor: COVER_COLOR.Teal,
      sources: [0, 1].map((index) => ({
        kind: place(`sources.${String(index)}.kind`),
        address: place(`sources.${String(index)}.address`),
        name: place(`sources.${String(index)}.name`)
      })) as never
    }),
    profile: { publishedAt: new Date('2026-12-24T13:14:15Z'), anonymous, promoted: true },
    author: { name: place('author.name'), avatarKey: place('author.avatarKey') },
    likes: 3,
    lastRunAt: new Date('2026-12-23T08:30:00Z')
  } satisfies PublicBotRecord
  return { record, numbers, configuration: markedConfiguration }
}
