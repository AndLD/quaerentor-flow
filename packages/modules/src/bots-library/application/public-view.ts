import {
  API_PREFIX,
  type BotConfiguration,
  type CoverColor,
  type Destination,
  type PostTemplate,
  type PublicBot,
  type PublicSettings,
  type PublicTemplate
} from '@quaerentor/contracts'
import { secretCleaner } from '@quaerentor/kernel'

// What the public sees of a bot (task 25.1) is a list of what may be shown, written out field by field, and nothing else: a field that is
// added to a bot's settings later is hidden until someone puts it here, and the marked-value test holds that.

const clean = secretCleaner()
/** An address with a scheme, or `www.`, in a text a user typed; or a link to a channel, which would name it. */
const ADDRESS = /\b(?:[a-z][a-z0-9+.-]*:\/\/|www\.|t\.me\/|telegram\.me\/)[^\s"'<>]*/gi

/** The place that an address of a text stands for: its host and nothing else, as the path, the query and the userinfo may hold a key. */
function hostOf(address: string): string {
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(address) ? address : `https://${address}`
  const host = URL.parse(withScheme)?.hostname ?? ''
  return host === '' ? '[link]' : host.replace(/^www\./, '')
}

/**
 * A text that a user typed, as the public may read it: what has the form of a key is cleaned, and an address in it is cut to its host. A
 * source, a word or a query may itself hold a key in an address, and a template may link the author's own channel, so no address of a
 * user's text is ever shown whole.
 */
export function publicText(text: string): string {
  return clean(text).replace(ADDRESS, hostOf)
}

/** An address of a source of the library without what may hold a key: the userinfo, the query and the fragment. The library shows it to everyone already. */
export function publicAddress(address: string): string {
  const url = URL.parse(address)
  if (url === null) return publicText(address)
  return `${url.protocol}//${url.host}${url.pathname === '/' ? '' : url.pathname}`
}

/** The path of a stored file, which the service serves itself, so that no address of the storage is ever told. */
export const publicFilePathOf = (key: string): string => `/${API_PREFIX}/files/${key}`

const line = <
  Line extends { readonly text: string; readonly style: string; readonly upperCase?: boolean | undefined }
>({
  text,
  style,
  upperCase
}: Line): { text: string; style: Line['style']; upperCase?: boolean } => ({
  text: publicText(text),
  style,
  ...(upperCase !== undefined && { upperCase })
})

/** A template's lines, and the kind of its media, never the media's address. */
function templateOf({
  header,
  subheader,
  summary,
  topic,
  topicNote,
  topicPart,
  item,
  footer,
  media
}: PostTemplate): PublicTemplate {
  return {
    header: line(header),
    ...(subheader && { subheader: line(subheader) }),
    ...(summary && { summary: line(summary) }),
    topic: line(topic),
    ...(topicNote && { topicNote: line(topicNote) }),
    topicPart: line(topicPart),
    item: {
      ...line(item),
      ...(item.linked !== undefined && { linked: item.linked }),
      ...(item.emoji !== undefined && { emoji: publicText(item.emoji) })
    },
    footer: footer.map((entry) => ({
      ...line(entry),
      ...(entry.prompt !== undefined && { prompt: publicText(entry.prompt) }),
      ...(entry.fallback !== undefined && { fallback: publicText(entry.fallback) }),
      ...(entry.maxLength !== undefined && { maxLength: entry.maxLength })
    })),
    ...(media && { media: { kind: media.kind } })
  }
}

/** The settings a bot shows: its topics, words and queries, its schedule and its templates, and the sources that the library suggests. */
export function publicSettingsOf(configuration: BotConfiguration, sources: PublicSettings['sources']): PublicSettings {
  const { description, topics, include, schedule, timeZone, destinations } = configuration
  return {
    gathers: publicText(description),
    topics: topics.map(({ id, name, icon, note, parts }) => ({
      id,
      name: publicText(name),
      ...(icon !== undefined && { icon: publicText(icon) }),
      ...(note !== undefined && { note: publicText(note) }),
      parts: parts.map((part) => ({ id: part.id, name: publicText(part.name) }))
    })),
    include: include.map(({ topicId, partId, words, queries }) => ({
      topicId,
      ...(partId !== undefined && { partId }),
      words: words.map(publicText),
      queries: queries.map(publicText)
    })),
    schedule: { times: [...schedule.times], timeZone },
    templates: destinations.map(({ template }: Destination) => templateOf(template)),
    sources: sources.map(({ kind, address, name }) => ({
      kind,
      address: publicAddress(address),
      name: publicText(name)
    }))
  }
}

/** What the store gives of a public bot. */
export interface PublicBotRecord {
  readonly id: string
  readonly name: string
  readonly configuration: BotConfiguration
  readonly profile: {
    readonly description: string
    readonly imageKey: string | null
    readonly coverImageKey: string | null
    readonly coverColor: CoverColor | null
    readonly publishedAt: Date
    readonly anonymous: boolean
    readonly promoted: boolean
  }
  /** The author's name and avatar as the user set them in their profile; the reader of the store gives nothing else of the account. */
  readonly author: { readonly name: string | null; readonly avatarKey: string | null }
  readonly likes: number
  readonly sources: PublicSettings['sources']
}

/** The day of a moment, at its start in UTC: the time of the day of a publishing could tie the bots that one author published together. */
const dayOf = (moment: Date): string => `${moment.toISOString().slice(0, 10)}T00:00:00.000Z`

/** The public view of a bot: the one place that builds what an open route answers. */
export function publicBotOf({ id, name, configuration, profile, author, likes, sources }: PublicBotRecord): PublicBot {
  // An anonymous bot names nobody, and a user with no name is never named by anything else
  const authorName = profile.anonymous ? null : author.name
  return {
    id,
    name: publicText(name),
    tags: [...configuration.tags].map(publicText),
    description: publicText(profile.description),
    language: configuration.language,
    image: profile.imageKey === null ? null : publicFilePathOf(profile.imageKey),
    coverImage: profile.coverImageKey === null ? null : publicFilePathOf(profile.coverImageKey),
    coverColor: profile.coverColor,
    publishedAt: dayOf(profile.publishedAt),
    // An anonymous bot names nobody: no name, no avatar, and so nothing that ties two bots to one author
    author:
      authorName !== null
        ? {
            name: publicText(authorName),
            avatar: author.avatarKey === null ? null : publicFilePathOf(author.avatarKey)
          }
        : null,
    likes,
    promoted: profile.promoted,
    settings: publicSettingsOf(configuration, sources)
  }
}
