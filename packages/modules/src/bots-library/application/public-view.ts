import { API_PREFIX, type PublicBot } from '@quaerentor/contracts'
import { secretCleaner } from '@quaerentor/kernel'
import { publicSettingsOf } from './public-settings.js'
import type { SnapshotContent } from './snapshot-content.js'

// What the public sees of a bot (task 25.1, widened by I-193) is what `public-settings.ts` reads of a snapshot through the lists of `PUBLIC_FIELDS`, and the
// marked-value test and the test of the fields hold that. The texts of the bot, its
// requests and its templates are shown as their author typed them: nothing in them is guessed to be a key, an email or an address, since a key belongs
// into a secret and the author is told so before publishing. What is taken out is exact: the bot's own channels (at the making of the snapshot,
// `own-channels.ts`), the values of the secrets (the settings hold names only), the private sources, the review and the keys.

const clean = secretCleaner()
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g

/**
 * The name of an author as the public may read it: the account's name is not a text of the bot, and one that holds what has the form of a key or an email
 * is cleaned, since an account name is meant to be a name.
 */
export const publicAuthorName = (name: string): string => clean(name).replace(EMAIL, '[email]')

/** The path of a stored file, which the service serves itself, so that no address of the storage is ever told. */
export const publicFilePathOf = (key: string): string => `/${API_PREFIX}/files/${key}`

/** The address of the service that counts the press of the button of a channel and leads on to the channel's link (I-243). */
export const publicChannelJoinPath = (botId: string, channelId: string): string =>
  `/${API_PREFIX}/bots-library/bots/${botId}/channels/${encodeURIComponent(channelId)}/join`

/** What the store gives of a public bot. */
export interface PublicBotRecord {
  readonly id: string
  /** What the snapshot holds of the bot (I-199): its name, tags, description, pictures, settings and sources. */
  readonly content: SnapshotContent
  readonly profile: {
    readonly publishedAt: Date
    readonly anonymous: boolean
    readonly promoted: boolean
  }
  /** The author's name and avatar as the user set them in their profile; the reader of the store gives nothing else of the account. */
  readonly author: { readonly name: string | null; readonly avatarKey: string | null }
  readonly likes: number
  /** When the newest finished run of the bot started; none before its first. */
  readonly lastRunAt: Date | null
}

/** The day of a moment, at its start in UTC: the time of the day of a publishing could tie the bots that one author published together. */
export const dayOf = (moment: Date): string => `${moment.toISOString().slice(0, 10)}T00:00:00.000Z`

/** The public view of a bot: the one place that builds what an open route answers. */
export function publicBotOf({ id, content, profile, author, likes, lastRunAt }: PublicBotRecord): PublicBot {
  // An anonymous bot names nobody, and a user with no name is never named by anything else
  const authorName = profile.anonymous ? null : author.name
  return {
    id,
    name: content.name,
    tags: [...content.tags],
    description: content.description,
    language: content.settings.language,
    image: content.imageKey === null ? null : publicFilePathOf(content.imageKey),
    coverImage: content.coverImageKey === null ? null : publicFilePathOf(content.coverImageKey),
    coverColor: content.coverColor,
    publishedAt: dayOf(profile.publishedAt),
    lastRunAt: lastRunAt === null ? null : dayOf(lastRunAt),
    // An anonymous bot names nobody: no name, no avatar, and so nothing that ties two bots to one author
    author:
      authorName !== null
        ? {
            name: publicAuthorName(authorName),
            avatar: author.avatarKey === null ? null : publicFilePathOf(author.avatarKey)
          }
        : null,
    likes,
    promoted: profile.promoted,
    // Only the channels that the owner chose: the name, and the address of the service that counts the press, never the link that it leads to
    channels: content.channels.map(({ id: channelId, name }) => ({
      id: channelId,
      name,
      join: publicChannelJoinPath(id, channelId)
    })),
    settings: publicSettingsOf(content.settings, content.sources)
  }
}
